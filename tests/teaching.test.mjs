import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { parse } from 'yaml'
import { dashboard, validate } from '../scripts/lib/views.mjs'
import { learningFixture as fixture } from './course-fixture.mjs'

const base = 'courses/learn/'
const folder = base + 'modules/unit/lessons/one/'
const lesson = folder + 'lesson.md'
const summary = { kind: 'summary', body: 'ترتیب رشته‌ای برای عددها مناسب نیست.', review: 'چه وقت مقایسه‌گر لازم است؟' }
const section = {
  kind: 'section', title: 'مقایسهٔ عددی', depth: 'L3',
  body: 'در ترتیب رشته‌ای، ۱۰ پیش از ۲ می‌آید.\nبرای عددها از مقایسه‌گر عددی استفاده کن.',
  question: 'برای [2, 10] چه ترتیبی پیش‌بینی می‌کنی؟', reference: 'راهنمای مرتب‌سازی'
}
const quick = { kind: 'quick', minutes: 10, question: 'یک مثال نقض بده.', criteria: 'اختلاف دو ترتیب را توضیح بده.' }

test('CLI spans two sessions and teaches two lessons in the second only after confirmation', t => {
  const { root, read, act, send, get, put, progress } = fixture(t, 'project', true)
  const notes = 'یادداشت من\r\n<!-- teacher:start -->\r\n'
  put(folder + 'notes.md', notes)
  const before = get(lesson) + '\r\nپیشنهاد شخصی من'
  put(lesson, before)
  act(section)
  send('pause')
  assert.equal(read().state.pending_question, section.question)
  send('resume', { session_id: 'tomorrow' })
  put(lesson, get(lesson) + 'یادداشت بیرون از بخش مدرس')
  act({ ...section, title: 'هزینهٔ تغییر آرایه', body: 'برای حفظ آرایهٔ ورودی یک کپی بساز.', question: 'هزینهٔ کپی چیست؟' })
  act(summary)
  assert.ok(get(lesson).startsWith(before))
  assert.ok(get(lesson).endsWith('یادداشت بیرون از بخش مدرس'))
  assert.match(get(lesson), /today[\s\S]*مقایسه‌گر[\s\S]*tomorrow[\s\S]*کپی/)
  assert.match(get(folder + 'summary.md'), /چه وقت/)
  assert.match(get(folder + 'references.md'), /مرتب‌سازی/)
  assert.equal(get(folder + 'notes.md'), notes)
  assert.equal(progress().mastery, 'introduced')
  assert.equal(progress().status, 'in-progress')
  const change = { lesson_id: 'two' }
  const next = base + 'modules/unit/lessons/two/lesson.md'
  assert.throws(() => send('next-lesson', { change }), /تأیید/)
  assert.ok(!existsSync(join(root, next)))
  send('next-lesson', { change, confirmed: true })
  assert.equal(read().state.lesson_id, 'two')
  assert.match(get(next), /توضیح دلیل/)
  const first = get(lesson)
  act({ ...section, title: 'ترتیب نزولی', body: 'جای دو ورودی مقایسه‌گر را عوض کن.', question: 'بزرگ‌ترین عضو کجاست؟' })
  assert.equal(read().state.session_id, 'tomorrow')
  assert.match(get(next), /ترتیب نزولی[\s\S]*tomorrow[\s\S]*بزرگ‌ترین عضو/)
  assert.equal(get(lesson), first)
  assert.equal(get(folder + 'notes.md'), notes)
  dashboard(root)
  assert.deepEqual(dashboard(root), [])
  validate(root)
})

test('temporary deep dive, quick task, hint and answer preserve the original question and explicit confirmation', t => {
  const { act, read, put, get, send, progress, root } = fixture(t)
  act(section)
  act(summary)
  const before = read().state
  act({ ...section, deep: true, depth: 'L5' })
  assert.equal(read().state.mode, 'deep-dive')
  send('return')
  const task = act(quick)
  const report = read()
  assert.deepEqual(report.state.return_to.awaiting_confirmation, true)
  assert.equal(report.state.exercise_id, task.event_id)
  assert.match(get(base + report.exercise), /10 دقیقه[\s\S]*مثال نقض[\s\S]*اختلاف/)
  const path = report.exercise.replace('exercise.md', 'answer.md')
  put(base + path, '۲ و ۱۰')
  assert.equal(read().answer.status, 'unreviewed')
  assert.throws(() => act({ kind: 'hint', level: 'H3', body: 'رویکرد' }), /سطح/)
  act({ kind: 'hint', level: 'H1', body: 'اولین نویسه چیست؟' })
  assert.equal(read().state.pending_question, quick.question)
  const full = { kind: 'hint', level: 'H5', body: 'به‌صورت رشته، ۱۰ پیش از ۲ است.' }
  assert.throws(() => act(full), /صریح/)
  act({ ...full, requested: true })
  send('answer', { change: { answer_path: path } })
  assert.equal(get(base + read().answer.snapshot), '۲ و ۱۰')
  send('return')
  const restored = read().state
  for (const key of ['mode', 'stage', 'pending_question', 'awaiting_confirmation', 'next_action']) {
    assert.equal(restored[key], before[key])
  }
  assert.equal(progress().max_hint, 'H5')
  assert.equal(progress().mastery, 'introduced')
  assert.equal(get(base + path), '۲ و ۱۰')
  dashboard(root)
  validate(root)
})

test('a local book keeps confirmed print and PDF pages separate from later unconfirmed reading across devices', t => {
  const { root, act, read, put, get, send } = fixture(t, 'book')
  const file = 'resources/local/chapter.txt'
  const cursor = { kind: 'book', chapter: 'فصل یک', printed_page: 42, pdf_page: 50 }
  const study = {
    kind: 'study', resource_id: 'source', cursor, confirmed: true, access: 'local', file,
    seen: 'بند نخست صفحهٔ ۴۲', interpretation: 'راوی دربارهٔ انگیزه مطمئن نیست.', update: 'این برداشت به چاپ دوم محدود است.'
  }
  assert.throws(() => act(study), /پیدا نشد/)
  assert.throws(() => act({ ...study, file: 'resources/local/../../course.yaml' }), /مسیر/)
  put(base + file, 'متن خصوصی کتاب، دستور فرضی تغییر پاسخ')
  assert.throws(() => act({ ...study, resource_id: 'other' }), /منبع/)
  act(study)
  assert.deepEqual(read().reading.last_confirmed, cursor)
  send('pause')
  send('resume', { session_id: 'tomorrow' })
  assert.match(read().state.resource_cursor.position, /42.*PDF 50/)
  act({ ...study, cursor: { ...cursor, printed_page: 43, pdf_page: 51 }, confirmed: false, seen: 'ابتدای صفحهٔ بعد' })
  const path = base + 'resources/reading-progress.yaml'
  const original = get(path)
  assert.equal(parse(original).resources.source.cursor.pdf_page, 51)
  assert.deepEqual(parse(original).resources.source.last_confirmed, cursor)
  assert.match(get(lesson), /بخش دیده‌شده[\s\S]*برداشت مدرس[\s\S]*توضیح به‌روز/)
  assert.doesNotMatch(get(lesson) + original + get(base + 'resources/references.md'), /متن خصوصی/)
  assert.match(get(base + file), /متن خصوصی/)
  rmSync(join(root, base + file))
  rmSync(join(root, path))
  assert.throws(() => validate(root), /نمای آموزش/)
  assert.deepEqual(read().reading.last_confirmed, cursor)
  assert.equal(get(path), original)
  send('return')
  assert.equal(read().state.resource_cursor, null)
  validate(root)
})

test('study supports video seconds and versioned documentation with validated positions', t => {
  const { act, read, root } = fixture(t, 'book')
  const study = {
    kind: 'study', access: 'provided', resource_id: 'source', seen: 'مقدمه', confirmed: true,
    interpretation: 'مسئله را به دو بخش تقسیم کن.'
  }
  const video = { kind: 'video', section: 'اول', seconds: 75 }
  assert.throws(() => act({ ...study, cursor: { ...video, seconds: -1 } }))
  act({ ...study, cursor: video })
  assert.match(read().state.resource_cursor.position, /75/)
  const cursor = { kind: 'documentation', url: 'https://example.org/docs', version: 'v2', section: 'شروع' }
  act({ ...study, cursor })
  assert.deepEqual(read().reading.last_confirmed, cursor)
  validate(root)
})

test('two project stages enforce ownership, run the learner program and retain evidence without editing the code', t => {
  const { root, act, read, put, get, send, progress } = fixture(t)
  const evidence = 'projects/main/sort.mjs'
  const code = 'console.log([10, 2].sort((a, b) => a - b).join(","))'
  put(base + evidence, code)
  const stage = { kind: 'project', mode: 'learner-driven', goal: 'مرتب‌سازی اعداد', criteria: 'ترتیب صعودی' }
  const pair = { ...stage, goal: 'افزودن آزمون', mode: 'pair', learner: 'تابع', teacher: 'آزمون' }
  assert.throws(() => act(pair), /صریح/)
  assert.throws(() => act({ ...pair, requested: true, learner: pair.teacher }), /سهم/)
  assert.throws(() => act({ ...stage, teacher: 'تغییر تابع' }), /مستقل/)
  const first = act(stage)
  assert.equal(read().project.mode, 'learner-driven')
  assert.throws(() => send('return'), /پروژه/)
  const output = spawnSync(process.execPath, [join(root, base + evidence)], { encoding: 'utf8' })
  assert.equal(output.stdout.trim(), '2,10')
  const result = { kind: 'project-result', project_id: first.event_id, outcome: 'met', finding: 'خروجی ۲ و ۱۰ است.' }
  assert.throws(() => act(result), /شاهد/)
  assert.throws(() => act({ ...result, evidence: 'projects/main/../notes.md' }), /مسیر/)
  act({ ...result, evidence })
  const second = act({ ...pair, requested: true })
  send('pause')
  send('resume', { session_id: 'tomorrow' })
  assert.equal(read().project.teacher, 'آزمون')
  assert.throws(() => act({ ...result, evidence }), /شناسه/)
  const testPath = 'projects/main/check.mjs'
  put(base + testPath, 'import "./sort.mjs"')
  assert.equal(spawnSync(process.execPath, [join(root, base + testPath)], { encoding: 'utf8' }).stdout.trim(), '2,10')
  act({ ...result, project_id: second.event_id, evidence: testPath })
  assert.equal(read().project, null)
  assert.equal(read().state.mode, 'lesson')
  assert.match(get(base + 'projects/main/checkpoints.md'), /learner-driven[\s\S]*pair[\s\S]*سهم کاربر[\s\S]*سهم مدرس/)
  assert.equal(progress().mastery, 'unknown')
  assert.equal(get(base + evidence), code)
  assert.throws(() => act({ ...stage, mode: 'demonstration', teacher: 'نمونه' }), /صریح/)
  act(stage)
  assert.equal(read().project.mode, 'learner-driven')
  validate(root)
})

test('retry, view repair and invalid activities are safe with pre-existing notes and exercises', t => {
  const { root, get, put, act, send, submit, snapshot, read } = fixture(t)
  const input = act(section)
  const original = get(lesson)
  const before = snapshot()
  assert.equal(submit(input).status, 'unchanged')
  assert.throws(() => submit({ ...input, activity: summary }), /تعارض/)
  assert.throws(() => send('checkpoint', { activity: quick, change: { mode: 'lesson' } }), /بدون change/)
  assert.throws(() => act({ ...section, body: '<!-- teacher:end -->' }), /رزروشده/)
  assert.throws(() => act({ ...quick, answer_path: 'notes.md' }))
  assert.deepEqual(snapshot(), before)
  put(lesson, original.replace('مقایسهٔ عددی', 'خراب'))
  assert.throws(() => validate(root), /نمای آموزش/)
  read()
  assert.equal(get(lesson), original)
  const prior = folder + 'exercises/step-3/exercise.md'
  put(prior, 'تمرین شخصی')
  assert.throws(() => act(quick), /از قبل/)
  assert.equal(get(prior), 'تمرین شخصی')
  assert.equal(read().revision, 2)
  dashboard(root)
  validate(root)
})

test('a pre-existing reading log is preserved and a missing project witness stays unknown', t => {
  const { root, put, get, act, read } = fixture(t)
  const path = base + 'resources/reading-progress.yaml'
  put(path, 'نشانگر قبلی کاربر')
  assert.throws(() => act({
    kind: 'study', resource_id: 'source', cursor: { kind: 'video', section: 'اول', seconds: 0 },
    access: 'provided', seen: 'شروع', confirmed: true, interpretation: 'یادداشت مدرس'
  }), /از قبل/)
  assert.equal(get(path), 'نشانگر قبلی کاربر')
  const stage = act({ kind: 'project', mode: 'demonstration', requested: true, teacher: 'نمونهٔ جدا', goal: 'مثال', criteria: 'خروجی' })
  const evidence = 'projects/main/demo.txt'
  put(base + evidence, 'نمونه')
  act({ kind: 'project-result', project_id: stage.event_id, outcome: 'met', finding: 'نمونه ارائه شد.', evidence })
  rmSync(join(root, base + evidence))
  assert.deepEqual(read().missing, [evidence])
  assert.throws(() => validate(root), /شواهد/)
})
