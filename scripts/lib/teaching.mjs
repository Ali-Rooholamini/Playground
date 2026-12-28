import { requireFile, segments } from './files.mjs'
import { exerciseTransition } from './assessment.mjs'

export function describeCursor(cursor) {
  switch (cursor.kind) {
    case 'book': return cursor.chapter + ' · چاپی ' + cursor.printed_page + ' · PDF ' + cursor.pdf_page
    case 'video': return cursor.section + ' · ثانیهٔ ' + cursor.seconds
    case 'documentation': return cursor.url + ' · نسخهٔ ' + cursor.version + ' · ' + cursor.section
  }
}

// Check device-specific access only when recording. Another device may lack the private source.
export function checkAccess(root, item, activity) {
  if (activity?.kind === 'study') {
    const { access, file, resource_id, cursor } = activity
    const resource = item.roadmap.resources.find(entry => entry.id === resource_id)
    if (access === 'local') {
      if (!file?.startsWith('resources/local/')) throw Error('فایل منبع را در resources/local/ دوره فراهم کنید.')
      requireFile(root, item.base + '/' + file)
    } else if (file || (access === 'online' && !resource?.url && !cursor.url)) {
      throw Error('نشانی یا روش دسترسی به منبع را بررسی کنید.')
    }
  }
  if (activity?.kind === 'project-result' && activity.evidence) {
    requireFile(root, item.base + '/' + activity.evidence)
  }
}

function projectRoles(activity) {
  const { mode, learner, teacher, requested } = activity
  if (mode === 'learner-driven') {
    if (teacher || requested) throw Error('در کار مستقل مدرس سهم اجرایی ندارد.')
  } else {
    if (!requested) throw Error('مشارکت یا نمایش نیازمند درخواست صریح است.')
    if (!teacher || (mode === 'pair' && (!learner || learner.trim() === teacher.trim()))) {
      throw Error('سهم اجرایی هر طرف را مشخص کنید.')
    }
  }
}

// Translate the typed activity to one existing transition. Never accept a second,
// caller-supplied position change alongside it.
export function teachingTransition(record, input) {
  const { state, item } = record
  const { activity: a, event_id } = input
  if (!a) {
    if (record.project && !['pause', 'switch', 'end', 'resume'].includes(input.action)) {
      throw Error('ابتدا نتیجهٔ مرحلهٔ باز پروژه را ثبت کنید.')
    }
    return input
  }
  if (!state || input.action !== 'checkpoint' || input.change) {
    throw Error('فعالیت پس از شروع، فقط با checkpoint و بدون change مجاز است.')
  }
  if (record.project && !['project-result', 'hint'].includes(a.kind)) {
    throw Error('ابتدا نتیجهٔ مرحلهٔ باز پروژه را ثبت کنید.')
  }
  const lesson = item.history.find(entry => entry.id === state.lesson_id)
  const move = (action, change) => ({ ...input, action, change })
  switch (a.kind) {
    case 'exercise':
      return exerciseTransition(record, input)
    case 'section': {
      const mode = a.deep ? 'deep-dive' : 'lesson'
      if (!a.deep && (state.return_to || state.mode !== 'lesson')) throw Error('ابتدا به درس اصلی برگردید.')
      return move(a.deep && state.mode !== mode ? 'enter' : 'checkpoint', {
        mode, stage: 'teaching', pending_question: a.question, next_action: 'پاسخ به پرسش همین بخش را بشنو.'
      })
    }
    case 'summary':
      if (state.return_to || ['awaiting-answer', 'awaiting-review'].includes(state.stage)) {
        throw Error('ابتدا فعالیت جاری درس را تعیین تکلیف کنید.')
      }
      return move('checkpoint', {
        stage: 'awaiting-confirmation', awaiting_confirmation: true,
        pending_question: 'بریم درس بعدی یا روی همین درس بمانیم؟', next_action: 'منتظر تصمیم صریح کاربر بمان.'
      })
    case 'hint': {
      if (!state.pending_question || state.awaiting_confirmation) throw Error('راهنمایی به سؤال باز نیاز دارد.')
      if (a.level === 'H5' && !a.requested) throw Error('پاسخ کامل به درخواست صریح نیاز دارد.')
      const key = JSON.stringify([state.lesson_id, state.exercise_id, state.attempt_id, state.pending_question])
      record.hints ??= new Map()
      const previous = record.hints.get(key) ?? 0
      const level = Number(a.level[1])
      if (level !== 5 && level > previous + 1) throw Error('هر بار یک سطح راهنمایی بدهید.')
      record.hints.set(key, Math.max(level, previous))
      return input
    }
    case 'quick':
      return move('enter', {
        mode: 'quick-practice', stage: 'awaiting-answer', exercise_id: event_id,
        pending_question: a.question, next_action: 'پاسخ همین تمرین کوتاه را بگیر.'
      })
    case 'study': {
      if (a.file) segments(a.file)
      const continuing = state.mode === 'resource' && state.return_to
      const position = (a.confirmed ? 'تأییدشده' : 'دیده‌شده، تأیید نشده') + ' · ' + describeCursor(a.cursor)
      return move(continuing ? 'checkpoint' : 'enter', {
        mode: 'resource', stage: 'activity', resource_cursor: { resource_id: a.resource_id, position },
        next_action: a.confirmed ? 'از نشانگر تأییدشده ادامه بده.' : 'موقعیت خوانده‌شده را تأیید کن.'
      })
    }
    case 'project':
      if (!lesson.project_checkpoint) throw Error('درس جاری نقطهٔ بررسی پروژه ندارد.')
      projectRoles(a)
      record.project = { id: event_id, ...a }
      return move('enter', {
        mode: 'project', stage: 'activity', pending_question: a.goal,
        next_action: 'معیار مرحله را بررسی کن — ' + a.criteria
      })
    case 'project-result':
      if (state.mode !== 'project' || record.project?.id !== a.project_id) {
        throw Error('شناسهٔ مرحلهٔ باز پروژه را بررسی کنید.')
      }
      if (a.evidence) {
        const parts = segments(a.evidence)
        if (parts[0] !== 'projects' || parts[1] !== 'main' || parts.length < 3 ||
            /^(checkpoints\.md|\.env(?:\..*)?)$/i.test(parts.at(-1))) {
          throw Error('شاهد باید خروجی پروژهٔ اصلی باشد.')
        }
      } else if (a.outcome !== 'unverified') throw Error('برای نتیجهٔ قطعی شاهد پروژه لازم است.')
      record.project = null
      return move('return')
  }
}

export function recordTeaching(record, checkpoint, state, progress) {
  const a = checkpoint.activity
  if (!a) return
  const { event_id, session_id } = checkpoint
  const { lesson_id } = state
  record.activities ??= []
  record.activities.push({ event_id, session_id, lesson_id, activity: a })
  if (a.kind === 'hint' && (!progress.max_hint || progress.max_hint < a.level)) progress.max_hint = a.level
  if (a.kind === 'section' && progress.mastery === 'unknown') progress.mastery = 'introduced'
  if (a.kind === 'study') {
    const { resource_id, cursor, seen, confirmed } = a
    const resources = record.reading ??= {}
    resources[resource_id] = {
      event_id, lesson_id, cursor, seen,
      last_confirmed: confirmed ? cursor : resources[resource_id]?.last_confirmed ?? null
    }
  }
}
