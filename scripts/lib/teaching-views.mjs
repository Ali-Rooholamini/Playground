import { serializeData } from './contracts.mjs'
import { inspect, readText, writeAtomic } from './files.mjs'
import { location } from './session-state.mjs'
import { describeCursor } from './teaching.mjs'
import { assessmentDocuments, assessmentQueue } from './assessment-views.mjs'

const start = '<!-- teacher:start -->'
const end = '<!-- teacher:end -->'

function teacherBlock(path, original, sections) {
  const block = sections.join('\n\n')
  if (block.includes(start) || block.includes(end)) throw Error('نشانهٔ رزروشده در محتوای مدرس است.')
  const newline = original.includes('\r\n') ? '\r\n' : '\n'
  const replacement = [start, block, end].join('\n').replace(/\r?\n/g, newline)
  if (!original.includes(start) && !original.includes(end)) {
    return original + (original ? newline + newline : '') + replacement + newline
  }
  const first = original.indexOf(start)
  const last = original.indexOf(end)
  if (first < 0 || last < first || original.lastIndexOf(start) !== first || original.lastIndexOf(end) !== last) {
    throw Error('نشانه‌های بخش مدرس را بررسی کنید. ' + path)
  }
  return original.slice(0, first) + replacement + original.slice(last + end.length)
}

function documents(record) {
  const files = new Map()
  function append(path, ...parts) {
    if (!files.has(path)) files.set(path, [])
    files.get(path).push(parts.filter(Boolean).join('\n\n'))
  }
  for (const { event_id, session_id, lesson_id, activity: a } of record.activities ?? []) {
    const { lesson, exercise } = location(record.item, { lesson_id, exercise_id: event_id })
    const dir = lesson.slice(0, -'lesson.md'.length)
    const stamp = 'جلسهٔ ' + session_id + ' · ' + event_id
    const projects = 'projects/main/checkpoints.md'
    switch (a.kind) {
      case 'section':
        append(lesson, '## ' + a.title + ' · ' + a.depth, stamp, a.body, 'پرسش — ' + a.question,
          a.reference && 'مرجع — ' + a.reference)
        if (a.reference) append(dir + 'references.md', '## ' + a.title, a.reference)
        break
      case 'summary':
        append(dir + 'summary.md', '## جمع‌بندی · ' + stamp, a.body, 'برای مرور — ' + a.review)
        break
      case 'hint':
        append(lesson, '### راهنمایی ' + a.level + ' · ' + stamp, a.body)
        break
      case 'exercise':
        append(exercise + '/exercise.md', '# ' + a.question, 'خروجی — ' + a.expected,
          'محدودیت‌ها — ' + a.constraints, 'پاسخ — ' + (a.answer_file ?? 'answer.md'),
          '## معیارهای بررسی', ...a.rubric.map(c => '- ' + c.id + ' · ' + c.objective + ' · ' + c.criterion))
        break
      case 'quick':
        append(exercise + '/exercise.md', '# تمرین کوتاه · ' + a.minutes + ' دقیقه', a.question,
          'معیار — ' + a.criteria, 'پاسخ را در این فایل ذخیره کن — ' + (a.answer_file ?? 'answer.md'))
        break
      case 'study': {
        const source = record.item.roadmap.resources.find(entry => entry.id === a.resource_id)
        const title = '## ' + source.title + ' · ' + describeCursor(a.cursor)
        const seen = 'بخش دیده‌شده — ' + a.seen
        const update = a.update && 'توضیح به‌روز — ' + a.update
        append(lesson, title, stamp, seen, 'برداشت مدرس — ' + a.interpretation, update)
        const status = a.confirmed ? 'تأییدشده' : 'در انتظار تأیید'
        for (const path of [dir + 'references.md', 'resources/references.md']) {
          append(path, title, stamp + ' · ' + status, seen, source.url)
        }
        break
      }
      case 'project':
        append(projects, '## ' + a.goal, stamp + ' · درس ' + lesson_id + ' · ' + a.mode,
          'معیار — ' + a.criteria, a.learner && 'سهم کاربر — ' + a.learner, a.teacher && 'سهم مدرس — ' + a.teacher)
        break
      case 'project-result':
        append(projects, '### نتیجهٔ ' + a.project_id + ' · ' + a.outcome, stamp, a.finding,
          a.evidence && 'شاهد — ' + a.evidence)
        break
    }
  }
  for (const { event_id, origin, side_topic, reference, updated_at, action, result } of record.annotations ?? []) {
    const source = [origin.lesson_id, origin.event_id, origin.stage, origin.pending_question, origin.next_action]
      .filter(Boolean).join(' · ')
    if (side_topic) {
      const { topic, reason, depth, priority } = side_topic
      append('context/backlog.md', '## ' + topic + ' · ' + event_id, 'مبدأ — ' + source,
        depth + ' · اولویت ' + priority + ' · ' + (action === 'enter' ? 'ورود به بحث' : 'برای بعد'),
        reason, result, updated_at)
    } else {
      append('context/decisions.md', '## ارجاع · ' + event_id, 'مبدأ — ' + source,
        [reference.course_id, reference.lesson_id, reference.event_id].join(' · '), result, updated_at)
    }
  }
  assessmentDocuments(record, append)
  return files
}

// Plan before committing the event, rebuild on resume, compare only on validate.
export function teachingViews(root, record, mode) {
  const { item, reading, latest, state } = record
  const files = documents(record)
  const changes = []
  const base = item.base + '/'
  const creating = mode === 'plan' && ['quick', 'exercise'].includes(latest?.checkpoint.activity?.kind)
  if (creating && inspect(root, base + location(item, state).exercise, true)) {
    throw Error('پوشهٔ تمرین از قبل وجود دارد. شناسهٔ تازه انتخاب کنید.')
  }
  if (latest?.checkpoint.action === 'next-lesson' || (state && item.roadmap.revision)) {
    const { lesson } = location(item, state)
    if (!files.has(lesson)) files.set(lesson, [])
  }
  for (const [path, sections] of files) {
    const actual = readText(root, base + path, true)
    let original = actual ?? ''
    if (path.endsWith('/lesson.md') && actual === undefined) {
      const current = item.history.find(entry => path.endsWith('/lessons/' + entry.id + '/lesson.md'))
      original = '# ' + current.title + '\n\n## هدف قابل سنجش\n\n' + current.objectives.map(o => '- ' + o).join('\n') + '\n'
    }
    const expected = sections.length ? teacherBlock(path, original, sections) : original
    if (actual !== expected) changes.push({ path, actual, expected })
  }
  if (state) {
    const path = 'context/review-queue.yaml'
    const actual = readText(root, base + path, true)
    if (mode === 'plan' && latest.checkpoint.action === 'start' && actual !== undefined) {
      throw Error('صف مرور قبلی را پیش از ثبت بررسی کنید.')
    }
    const expected = assessmentQueue(record)
    if (actual?.replaceAll('\r\n', '\n') !== expected) changes.push({ path, actual, expected })
  }
  if (reading) {
    const path = 'resources/reading-progress.yaml'
    const actual = readText(root, base + path, true)
    if (mode === 'plan' && actual !== undefined && latest.checkpoint.activity?.kind === 'study' &&
        !record.activities.slice(0, -1).some(entry => entry.activity.kind === 'study')) {
      throw Error('فایل نشانگر از قبل وجود دارد. ابتدا محتوای آن را بررسی کنید. ' + path)
    }
    const expected = serializeData('reading-progress', { schema_version: 1, resources: reading })
    if (actual?.replaceAll('\r\n', '\n') !== expected) changes.push({ path, actual, expected })
  }
  if (mode === 'check' && changes.length) throw Error('نمای آموزش ناسازگار است. resume را اجرا کنید. ' + changes[0].path)
  if (mode === 'write') {
    for (const { path, actual, expected } of changes) {
      if (readText(root, base + path, true) !== actual) throw Error('فایل هنگام ثبت تغییر کرد. ' + path)
      writeAtomic(root, base + path, expected)
    }
  }
  return new Set(changes.map(change => change.path))
}
