import { validateData } from './contracts.mjs'
import { segments } from './files.mjs'
import { recordTeaching, teachingTransition } from './teaching.mjs'
import { checkAssessmentAction, recordAssessment } from './assessment.mjs'

export function location(item, state) {
  const { lesson_id, exercise_id } = state
  const module = item.roadmap.modules.find(m => m.lessons.some(lesson => lesson.id === lesson_id))
  const storage = item.history.find(lesson => lesson.id === lesson_id)?.storage_module ?? module?.id
  if (!storage) throw Error('شناسهٔ درس در نقشهٔ راه نیست. ' + lesson_id)
  const folder = 'modules/' + storage + '/lessons/' + lesson_id
  return {
    lesson: folder + '/lesson.md',
    exercise: exercise_id ? folder + '/exercises/' + exercise_id : null
  }
}

export function evidencePath(item, state) {
  const { exercise } = location(item, state)
  return exercise + '/attempts/' + state.attempt_id + '/' + segments(state.answer_path).at(-1)
}

export function checkAnswerPath(item, state, path) {
  const { exercise } = location(item, state)
  const parts = segments(path)
  if (!exercise || parts.slice(0, -1).join('/') !== exercise ||
      /^(exercise\.md|review\.md|attempts|agents\.md|\.env(?:\..*)?)$/i.test(parts.at(-1))) {
    throw Error('مسیر پاسخ باید فایل مستقل کاربر در پوشهٔ همین تمرین باشد.')
  }
}

export function initialPosition(lesson_id) {
  return {
    lesson_id, stage: 'ready', mode: 'lesson', return_to: null,
    exercise_id: null, attempt_id: null, answer_path: null, reviewed_at: null,
    resource_cursor: null, pending_question: null, next_action: 'هدف درس را مرور کن.',
    relevant_paths: [], awaiting_confirmation: false
  }
}

function checkPosition(item, state) {
  const lesson = item.history.find(entry => entry.id === state.lesson_id)
  if (!lesson) throw Error('شناسهٔ درس در نقشهٔ راه نیست. ' + state.lesson_id)
  if (state.resource_cursor && !lesson.resources.includes(state.resource_cursor.resource_id)) {
    throw Error('نشانگر باید به منبع همین درس اشاره کند.')
  }
  for (const path of state.relevant_paths) segments(path)
  if (state.answer_path) checkAnswerPath(item, state, state.answer_path)
  if (state.stage === 'awaiting-answer' && !state.pending_question) {
    throw Error('در انتظار پاسخ، متن سؤال معلق را ثبت کنید.')
  }
  if (state.stage === 'awaiting-review' && !state.attempt_id) throw Error('برای بررسی ابتدا پاسخ را ثبت کنید.')
  if ((state.stage === 'awaiting-confirmation') !== state.awaiting_confirmation) {
    throw Error('مرحله و تأیید معلق باید سازگار باشند.')
  }
}

function transition(item, previous, event) {
  const { checkpoint, updated_at } = event
  const { action, change = {}, confirmed, session_id, event_id } = checkpoint
  if ((!previous) !== (action === 'start')) throw Error('فقط اولین ثبت دوره باید start باشد.')
  if (previous?.paused && !['resume', 'end'].includes(action)) throw Error('ابتدا جلسهٔ متوقف را با resume فعال کنید.')
  if (previous && action !== 'resume' && previous.session_id !== session_id) {
    throw Error('تغییر شناسهٔ جلسه فقط با resume ممکن است.')
  }
  if (['next-lesson', 'finish-lesson'].includes(action) !== Boolean(confirmed)) throw Error('پایان یا عبور به درس بعد به تأیید صریح نیاز دارد.')
  if (['pause', 'switch', 'end', 'return', 'resume', 'review', 'finish-lesson'].includes(action) && checkpoint.change) {
    throw Error('این اقدام نباید موقعیت درس را تغییر دهد.')
  }
  if (change.lesson_id && !['start', 'next-lesson'].includes(action) && checkpoint.activity?.kind !== 'exercise') {
    throw Error('درس فقط در شروع یا با تأیید عبور تعیین می‌شود.')
  }
  let position = previous
  switch (action) {
    case 'finish-lesson':
      if (!previous.awaiting_confirmation || previous.return_to) throw Error('ابتدا به مرحلهٔ انتظار تأیید درس برگردید.')
      position = { ...initialPosition(previous.lesson_id), next_action: 'تصمیم پایان درس ثبت شد.' }
      break
    case 'start':
    case 'next-lesson': {
      if (previous && (!previous.awaiting_confirmation || previous.return_to)) {
        throw Error('ابتدا به درس اصلی و مرحلهٔ انتظار تأیید برگردید.')
      }
      if (!change.lesson_id) throw Error('شناسهٔ درس مقصد لازم است.')
      position = initialPosition(change.lesson_id)
      break
    }
    case 'enter':
      if (previous.return_to || !change.mode) throw Error('برای تغییر حالت موقت، ابتدا به درس اصلی برگردید و حالت را بدهید.')
      position = { ...initialPosition(previous.lesson_id), return_to: previous }
      break
    case 'return':
      if (!previous.return_to) throw Error('نقطهٔ بازگشت وجود ندارد.')
      position = previous.return_to
      break
    case 'answer':
      if (Object.keys(change).some(k => k !== 'answer_path') || !(change.answer_path ?? previous.answer_path) ||
          change.answer_path === null) throw Error('برای ثبت تلاش فقط مسیر پاسخ را بدهید.')
      position = {
        ...previous, attempt_id: event_id, reviewed_at: null, stage: 'awaiting-review',
        next_action: 'پاسخ ثبت‌شده را بررسی کن.'
      }
      break
    case 'review':
      if (!previous.attempt_id || previous.reviewed_at) throw Error('بررسی به یک تلاش ثبت‌شدهٔ بررسی‌نشده نیاز دارد.')
      position = { ...previous, stage: 'feedback', reviewed_at: updated_at, next_action: 'بازخورد را مرور کن.' }
      break
    case 'checkpoint':
      if (previous.awaiting_confirmation && !checkpoint.side_topic && !checkpoint.reference) {
        throw Error('تأیید معلق را با تغییر معمولی حذف نکنید.')
      }
      if (('exercise_id' in change && change.exercise_id !== previous.exercise_id) ||
          ('answer_path' in change && change.answer_path !== previous.answer_path)) {
        position = { ...previous, answer_path: null, attempt_id: null, reviewed_at: null }
      }
      break
  }
  const state = {
    ...position, ...change, schema_version: 1, revision: checkpoint.expected_revision + 1,
    event_id, session_id, updated_at, paused: ['pause', 'switch', 'end'].includes(action)
  }
  validateData('state', state)
  checkPosition(item, state)
  return state
}

// Replaying a checkpoint never consults the current contents of a mutable answer.
export function applyEvent(record, event) {
  const { item, events } = record
  const { evidence, initial_progress, updated_at } = event
  let { checkpoint } = event
  const { action, course_id, event_id, expected_revision } = checkpoint
  if (course_id !== item.course.id || expected_revision !== events.size || events.has(event_id) ||
      Boolean(initial_progress) !== (events.size === 0) || Boolean(evidence) !== (action === 'answer') ||
      (record.state && Date.parse(updated_at) < Date.parse(record.state.updated_at))) {
    throw Error('دوره، نسخه یا زنجیرهٔ رویداد نامعتبر است. ' + event_id)
  }
  if (action === 'end' || action === 'resume') {
    for (const prior of events.values()) {
      if (prior.checkpoint.session_id === checkpoint.session_id && prior.checkpoint.action === 'end') {
        throw Error('جلسه بسته شده است. برای ادامه شناسهٔ جلسهٔ تازه بدهید.')
      }
    }
  }
  checkAssessmentAction(record, checkpoint)
  const { side_topic, reference } = checkpoint
  if (side_topic || reference) {
    if (!record.state || checkpoint.activity || checkpoint.change || checkpoint.actual_minutes || checkpoint.decision ||
        (side_topic && reference) || (reference && action !== 'checkpoint') ||
        (side_topic && !['enter', 'checkpoint'].includes(action))) {
      throw Error('ارجاع یا بحث جانبی را مستقل و پس از شروع ثبت کنید.')
    }
    const origin = record.state
    const entries = record.annotations ??= []
    entries.push({ event_id, origin, side_topic, reference, action, updated_at, result: checkpoint.result })
    if (action === 'enter') {
      checkpoint = { ...checkpoint, change: {
        mode: 'discussion', stage: 'activity', pending_question: side_topic.topic,
        next_action: 'بحث جانبی را پی بگیر و سپس به درس برگرد.'
      } }
    }
  }
  const resolved = teachingTransition(record, checkpoint)
  if (['quick', 'exercise'].includes(checkpoint.activity?.kind)) {
    const { exercise } = location(item, { lesson_id: resolved.change.lesson_id ?? record.state.lesson_id, exercise_id: event_id })
    resolved.change.answer_path = exercise + '/' + (checkpoint.activity.answer_file ?? 'answer.md')
  }
  const state = transition(item, record.state, { ...event, checkpoint: resolved })
  if (evidence && evidence.path !== evidencePath(item, state)) throw Error('مسیر شاهد با تلاش سازگار نیست.')
  if (initial_progress) record.progress = structuredClone(initial_progress)
  const progress = record.progress.lessons[state.lesson_id] ??= {
    status: 'not-started', mastery: 'unknown', objectives_met: [], evidence: [], attempts: 0,
    max_hint: null, last_studied: null, next_review: null, review_reason: null, actual_minutes: null
  }
  if (!side_topic && !reference && !['completed', 'skipped'].includes(progress.status)) {
    progress.status = state.paused ? 'paused' : state.exercise_id ? 'practicing' : 'in-progress'
  }
  if (!side_topic && !reference) progress.last_studied = updated_at
  recordTeaching(record, checkpoint, state, progress)
  recordAssessment(record, event, state, progress)
  if (evidence) {
    progress.attempts++
    progress.evidence.push(evidence.path)
  }
  events.set(event_id, event)
  record.state = state
  record.latest = event
}
