import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readData, serializeData, validateData, validateId } from './contracts.mjs'
import { inspect, requireFile, segments, withLock, writeAtomic } from './files.mjs'
import { lastActivity, replay, syncLast, syncView } from './session-log.mjs'
import { applyEvent, checkAnswerPath, evidencePath, initialPosition, location } from './session-state.mjs'
import { checkAccess } from './teaching.mjs'
import { teachingViews } from './teaching-views.mjs'
import { suggestions } from './assessment.mjs'
import { sessionReport, trackSession } from './learning-log.mjs'
import { dashboard } from './views.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

function answerInfo(root, record, missing) {
  const { item, events, state } = record
  if (!state?.answer_path) return null
  const path = inspect(root, item.base + '/' + state.answer_path)
  const snapshot = events.get(state.attempt_id)?.evidence
  let status = 'waiting'
  if (path) {
    status = 'unreviewed'
    if (state.reviewed_at && Math.floor(statSync(path).mtimeMs) <= Date.parse(state.reviewed_at) &&
        hash(readFileSync(path)) === snapshot.sha256) status = 'reviewed'
  } else if (snapshot) missing.add(state.answer_path)
  if (snapshot && (!path || missing.has(snapshot.path))) status = 'unknown'
  return { path: state.answer_path, snapshot: snapshot?.path ?? null, status }
}

function inspectRecord(root, record, checkAll = false) {
  for (const { reference } of record.annotations ?? []) {
    if (!reference) continue
    if (reference.course_id === record.item.course.id) throw Error('ارجاع باید به دورهٔ دیگری باشد.')
    const source = replay(root, reference.course_id)
    const evidence = source.events.get(reference.event_id)?.evidence
    if (!evidence ||
        !evidence.path.includes('/lessons/' + reference.lesson_id + '/') ||
        hash(readFileSync(requireFile(root, source.item.base + '/' + evidence.path))) !== evidence.sha256) {
      throw Error('درس و نسخهٔ شاهد دورهٔ مرجع را بررسی کنید.')
    }
  }
  const { item, state, events } = record
  const position = state ?? initialPosition(item.lessons[0].id)
  const { lesson, exercise } = location(item, position)
  const prompt = exercise && exercise + '/exercise.md'
  const missing = new Set()
  for (const path of [lesson, prompt, ...position.relevant_paths].filter(Boolean)) {
    if (!inspect(root, item.base + '/' + path)) missing.add(path)
  }
  for (const { evidence, checkpoint } of events.values()) {
    const activity = checkpoint.activity
    if (activity?.kind === 'project-result' && activity.evidence &&
        !inspect(root, item.base + '/' + activity.evidence)) missing.add(activity.evidence)
    if (!evidence) continue
    if (!checkAll && checkpoint.event_id !== position.attempt_id && !record.reviews?.length) continue
    const path = inspect(root, item.base + '/' + evidence.path)
    if (!path || hash(readFileSync(path)) !== evidence.sha256) missing.add(evidence.path)
  }
  const answer = answerInfo(root, record, missing)
  let next_action = position.next_action
  if (missing.size) next_action = 'ابتدا شاهد گم‌شده یا ناسازگار را بررسی کن.'
  else if (position.reviewed_at && answer?.status === 'unreviewed') next_action = 'نسخهٔ جدید پاسخ را پیش از بررسی ثبت کن.'
  const last = record.reviews?.at(-1)
  const review = last && { attempt_id: last.report.attempt_id, path: last.path, result: last.result, hint: last.hint }
  const minutes = Object.values(record.progress.lessons).map(p => p.actual_minutes).filter(m => m !== null)
  return {
    course_id: item.course.id, revision: events.size, lesson, exercise: prompt, next_action,
    review: missing.size ? null : review ?? null,
    due: suggestions(item, record.progress), actual_minutes: minutes.length ? minutes.reduce((a, b) => a + b) : null,
    pending_mock: record.mock?.map(id => record.tasks.get(id).attempt?.id).filter(Boolean) ?? [],
    state: state ?? { ...position, revision: 0 }, answer,
    result: record.latest?.checkpoint.result ?? null,
    project: record.project ?? null,
    reading: position.resource_cursor ? record.reading?.[position.resource_cursor.resource_id] ?? null : null,
    evidence_status: missing.size ? 'unknown' : 'available', missing: [...missing]
  }
}

function current(report) {
  const { state, answer, result, lesson, exercise, missing } = report
  const lines = [
    '# نقطهٔ ادامه', '',
    'جلسه — ' + state.session_id + ' · نسخه ' + state.revision + ' · ' + state.updated_at,
    'درس — ' + state.lesson_id + ' · ' + lesson,
    'مرحله — ' + state.stage + ' · ' + state.mode + (state.paused ? ' · متوقف' : ''),
    'نتیجه — ' + result
  ]
  if (exercise) lines.push('تمرین — ' + exercise)
  if (state.pending_question) lines.push('پرسش — ' + state.pending_question)
  if (answer) lines.push('پاسخ — ' + answer.path + ' · ' + answer.status)
  if (answer?.snapshot) lines.push('شاهد — ' + answer.snapshot)
  if (report.review) lines.push('آخرین بررسی — ' + report.review.path + ' · ' + report.review.result)
  if (state.resource_cursor) lines.push('نشانگر — ' + state.resource_cursor.resource_id + ' · ' + state.resource_cursor.position)
  if (report.project) lines.push('پروژه — ' + report.project.id + ' · ' + report.project.mode + ' · projects/main/checkpoints.md')
  if (state.awaiting_confirmation) lines.push('عبور به درس بعد منتظر تأیید صریح است.')
  if (state.return_to) lines.push('بازگشت — ' + state.return_to.lesson_id + ' · ' + state.return_to.stage)
  if (missing.length) lines.push('شواهد نامشخص — ' + missing.join('، '))
  lines.push('اقدام بعدی — ' + report.next_action)
  return lines.map(line => line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('[', '&#91;')).join('\n\n') + '\n'
}

function syncCourse(root, record, check = false) {
  teachingViews(root, record, check ? 'check' : 'write')
  const report = inspectRecord(root, record, check)
  if (!record.state) return report
  if (check && report.missing.length) throw Error('شواهد گم‌شده یا ناسازگار — ' + report.missing.join('، '))
  const base = record.item.base + '/context/'
  syncView(root, base + 'progress.yaml', serializeData('progress', record.progress), check)
  syncView(root, base + 'state.yaml', serializeData('state', record.state), check)
  syncView(root, base + 'current.md', current(report), check)
  if (record.latest.checkpoint.action === 'end') report.path = sessionReport(root, record, report, check)
  return report
}

export function validateSessions(root, courses) {
  for (const { course } of courses) syncCourse(root, replay(root, course.id), true)
  syncLast(root, true)
}

export function resume(root, course, cwd = root) {
  const parts = relative(root, cwd).split(/[\\/]/)
  const id = course ?? (parts[0] === 'courses' ? parts[1] : undefined) ?? lastActivity(root)?.course_id
  if (!id) throw Error('هنوز فعالیت معتبری ثبت نشده است. دوره را با --course مشخص کنید.')
  validateId(id)
  return withLock(root, 'course-' + id, () => {
    const record = replay(root, id)
    const report = syncCourse(root, record)
    syncLast(root)
    return report
  })
}

function saveUnique(root, path, bytes) {
  const existing = inspect(root, path)
  if (!existing) writeAtomic(root, path, bytes)
  else if (!readFileSync(existing).equals(bytes)) throw Error('شاهد موجود را بازنویسی نکنید. ' + path)
}

function conflict(root, record, input) {
  let retained = ''
  if (input.action === 'answer') {
    const original = [...record.events.values()].slice(0, input.expected_revision)
    if (original.length && original.length === input.expected_revision) {
      const prior = { item: record.item, events: new Map() }
      for (const event of original) applyEvent(prior, event)
      const path = input.change?.answer_path ?? prior.state.answer_path
      if (path) {
        checkAnswerPath(record.item, prior.state, path)
        const bytes = readFileSync(requireFile(root, record.item.base + '/' + path))
        const copy = '.playground/conflicts/' + input.course_id + '/' + input.event_id + '-' + hash(bytes)
        saveUnique(root, copy, bytes)
        retained = ' رونوشت محلی پاسخ — ' + copy
      }
    }
  }
  throw Error('تعارض نسخه. نسخهٔ کنونی ' + record.events.size + ' است. ابتدا resume را اجرا کنید.' + retained)
}

function recordEvent(root, record, input) {
  const { item, events, state } = record
  const { action, event_id, expected_revision, change } = input
  const existing = events.get(event_id)
  if (existing) {
    if (!isDeepStrictEqual(existing.checkpoint, input)) throw Error('تعارض محتوای شناسهٔ رویداد. ' + event_id)
    return 'unchanged'
  }
  if (expected_revision !== events.size) conflict(root, record, input)
  if (item.course.status === 'archived') throw Error('ثبت در دورهٔ بایگانی‌شده مجاز نیست.')
  if (item.course.status !== 'active') throw Error('ابتدا وضعیت دوره را به active برگردانید.')
  if (input.activity?.kind === 'exercise' && input.activity.lesson_id &&
      !item.lessons.some(lesson => lesson.id === input.activity.lesson_id)) {
    throw Error('برای تمرین یکی از درس‌های فعال را انتخاب کنید.')
  }
  if (['start', 'next-lesson'].includes(action)) {
    const index = state ? item.lessons.findIndex(lesson => lesson.id === state.lesson_id) + 1 : 0
    if (!item.lessons[index] || change?.lesson_id !== item.lessons[index].id) {
      throw Error('شناسهٔ درس مقصد را طبق ترتیب نقشهٔ راه بررسی کنید.')
    }
  }
  const event = { schema_version: 1, checkpoint: input, updated_at: new Date().toISOString() }
  if (!state) event.initial_progress = record.progress
  let bytes
  if (action === 'answer') {
    const source = change?.answer_path ?? state?.answer_path
    if (!source || !state) throw Error('ابتدا مسیر پاسخ تمرین جاری را مشخص کنید.')
    checkAnswerPath(item, state, source)
    bytes = readFileSync(requireFile(root, item.base + '/' + source))
    if (record.tasks?.has(state.exercise_id) && state.attempt_id &&
        hash(bytes) === events.get(state.attempt_id).evidence.sha256) {
      throw Error('همین نسخه قبلاً ثبت شده است. از شناسهٔ تلاش موجود استفاده کنید.')
    }
    const path = evidencePath(item, { ...state, answer_path: source, attempt_id: event_id })
    event.evidence = { path, sha256: hash(bytes) }
  }
  if (action === 'review' && state?.attempt_id) {
    const source = requireFile(root, item.base + '/' + state.answer_path)
    if (hash(readFileSync(source)) !== events.get(state.attempt_id).evidence.sha256) {
      throw Error('پاسخ تغییر کرده است. ابتدا تلاش جدید را ثبت کنید.')
    }
    for (const id of record.mock ?? []) {
      const attempt = record.tasks.get(id).attempt
      if (!attempt) throw Error('هنوز پاسخ سؤال مصاحبه ثبت نشده است.')
      const { path, sha256 } = events.get(attempt.id).evidence
      const live = [...path.split('/').slice(0, -3), path.split('/').at(-1)].join('/')
      if (hash(readFileSync(requireFile(root, item.base + '/' + live))) !== sha256) {
        throw Error('پاسخ قبلی مصاحبه تغییر کرده است. نسخه‌ها را بررسی کنید.')
      }
    }
  }
  validateData('event', event)
  applyEvent(record, event)
  checkAccess(root, item, input.activity)
  const generated = teachingViews(root, record, 'plan')
  const report = inspectRecord(root, record)
  const missing = report.missing.filter(path => path !== event.evidence?.path && !generated.has(path))
  if (missing.length) throw Error('شواهد گم‌شده یا ناسازگار — ' + missing.join('، '))
  const path = item.base + '/context/events/' + event_id + '.yaml'
  if (inspect(root, path)) throw Error('شناسهٔ رویداد از قبل وجود دارد.')
  const content = serializeData('event', event)
  serializeData('progress', record.progress)
  if (bytes) saveUnique(root, item.base + '/' + event.evidence.path, bytes)
  writeAtomic(root, path, content)
  return 'recorded'
}

export function checkpoint(root, input) {
  validateData('checkpoint', input)
  return withLock(root, 'course-' + input.course_id, () => trackSession(root, input, () => {
    const record = replay(root, input.course_id)
    const status = recordEvent(root, record, input)
    try {
      const report = syncCourse(root, record)
      syncLast(root)
      if (input.action === 'end' && report.state.event_id === input.event_id) {
        dashboard(root, input.course_id)
        return { status, revision: report.revision, event_id: input.event_id, report: report.path }
      }
      return { status, revision: report.revision, event_id: input.event_id }
    } catch (error) {
      throw Error('رویداد ثبت شده است. پس از رفع خطا resume را اجرا کنید. ' + (error.code ?? error.message))
    }
  }))
}

export function checkpointFile(root, path) {
  const parts = segments(path)
  if (parts.length !== 3 || parts[0] !== '.playground' || parts[1] !== 'checkpoints' || !parts[2].endsWith('.yaml')) {
    throw Error('مسیر ورودی باید .playground/checkpoints/<name>.yaml باشد.')
  }
  return checkpoint(root, readData(root, path, 'checkpoint'))
}
