import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { parse } from 'yaml'
import { localDate, suggestions } from '../scripts/lib/assessment.mjs'
import { dashboard, validate } from '../scripts/lib/views.mjs'
import { learningFixture } from './course-fixture.mjs'

const base = 'courses/learn/'
const context = base + 'context/'
const summary = { kind: 'summary', body: 'مقایسه‌گر تعیین‌کننده است.', review: 'چرا ترتیب فرق می‌کند؟' }
const exercise = {
  kind: 'exercise', mode: 'exercise', question: 'دو عدد را مرتب کن.', answer_file: 'answer.mjs',
  expected: 'خروجی صعودی', constraints: 'بدون کتابخانه',
  rubric: [{ id: 'sort', objective: 'توضیح دلیل', criterion: 'ترتیب درست همراه با استدلال' }]
}
const report = (attempt_id, outcome = 'met') => ({
  attempt_id, reviewer: 'teacher', tests: 'مقایسه با خروجی مورد انتظار',
  criteria: [{
    id: 'sort', outcome, reference: 'سطر اول', priority: 'high', confidence: 'high',
    finding: outcome === 'met' ? 'با معیار سازگار است.' : 'مقایسه‌گر جا افتاده است.', hint: 'دو رقم را مقایسه کن.'
  }],
  unchecked: ['ورودی تهی'], next_test: 'دامنهٔ تازه را بررسی کن.'
})
const decision = { status: 'completed', reason: 'شواهد و جمع‌بندی پذیرفته شد.' }

function fixture(t, cli = false) {
  const f = learningFixture(t, cli ? 'project' : 'book', cli)
  const ask = (question, mode = 'exercise', options) => f.act({ ...exercise, mode, question, ...options })
  function answer(text) {
    const path = f.read().state.answer_path
    f.put(base + path, text)
    return f.send('answer').event_id
  }
  const review = (...reports) => f.send('review', { reports })
  const queue = () => parse(f.get(context + 'review-queue.yaml')).items
  return { ...f, ask, answer, review, queue }
}

test('CLI separates full help, independent solution, failed assessment and fresh retest with inspectable evidence', t => {
  const { root, read, ask, act, get, answer, review, progress, queue, send } = fixture(t, true)
  const first = 'console.log([10,2].sort((a,b)=>a-b)) // عددی'
  ask(exercise.question)
  assert.match(get(base + read().exercise), /صعودی[\s\S]*بدون کتابخانه[\s\S]*استدلال/)
  act({ kind: 'hint', level: 'H5', body: first, requested: true })
  const aided = answer(first)
  const copy = read().answer.snapshot
  review(report(aided))
  const original = read().review
  assert.equal(original.result, 'assisted')
  assert.equal(original.hint, 'H5')
  assert.equal(progress().mastery, 'assisted')
  ask('سه نمره را مرتب کن.')
  const fresh = answer('console.log([30,4,1].sort((a,b)=>a-b)) // مقایسهٔ عددی')
  review(report(fresh))
  assert.equal(progress().mastery, 'independent')
  assert.equal(read().review.hint, 'H0')
  ask('مقایسه را روی اعداد چندرقمی بسنج.', 'assessment')
  const failed = answer('console.log([2,10].sort())')
  const run = () => spawnSync(process.execPath, [join(root, base + read().answer.snapshot)], { encoding: 'utf8' }).stdout.trim()
  assert.equal(run(), '[ 10, 2 ]')
  review(report(failed, 'unmet'))
  assert.equal(progress().mastery, 'unknown')
  assert.deepEqual(progress().objectives_met, [])
  assert.match(get(context + 'weaknesses.md'), /جا افتاده/)
  assert.match(queue()[0].reason, /مجدد/)
  const failurePath = base + read().review.path
  ask('ترتیب قیمت‌ها را با مثال نقض نشان بده.', 'assessment')
  const retest = answer('console.log([30,2].sort((a,b)=>a-b)) // ترتیب عددی')
  assert.equal(run(), '[ 2, 30 ]')
  review(report(retest))
  assert.equal(progress().attempts, 4)
  assert.equal(progress().max_hint, 'H5')
  assert.equal(progress().mastery, 'independent')
  assert.deepEqual(progress().objectives_met, ['توضیح دلیل'])
  assert.doesNotMatch(get(context + 'weaknesses.md'), /جا افتاده/)
  assert.match(get(failurePath), /unmet/)
  assert.match(get(base + original.path), /H5[\s\S]*بدون ارزیابی مستقل[\s\S]*سطر اول[\s\S]*ورودی تهی/)
  assert.equal(get(base + copy), first)
  send('return')
  act(summary)
  send('next-lesson', { confirmed: true, change: { lesson_id: 'two' }, decision })
  assert.equal(progress().status, 'completed')
  dashboard(root)
  assert.deepEqual(dashboard(root), [])
  assert.match(get('README.md'), /1\/1/)
  validate(root)
})

test('incomplete rubrics, stale IDs, edited answers and duplicate submissions leave no grade', t => {
  const { root, read, act, answer, review, send, get, put, progress, submit, snapshot } = fixture(t)
  const [criterion] = exercise.rubric
  assert.throws(() => act({ ...exercise, rubric: [criterion, criterion] }), /تکراری/)
  assert.throws(() => act({ ...exercise, rubric: [{ ...criterion, objective: 'دیگر' }] }), /هدف/)
  assert.throws(() => act({ ...exercise, answer_file: '../notes.md' }), /مسیر/)
  act({ ...exercise, rubric: [criterion, { ...criterion, id: 'reason' }] })
  const id = answer('پاسخ من')
  const file = base + read().answer.path
  const copy = base + read().answer.snapshot
  const full = report(id)
  const second = { ...full.criteria[0], id: 'reason', outcome: 'unverified' }
  full.criteria.push(second)
  const before = snapshot()
  assert.throws(() => send('answer'), /قبلاً/)
  assert.throws(() => send('review'), /گزارش/)
  assert.throws(() => review(report(id)), /معیار/)
  assert.throws(() => review({ ...full, criteria: [second, second] }), /معیار/)
  assert.throws(() => review({ ...full, attempt_id: 'other' }), /تلاش/)
  assert.throws(() => review({ ...full, mastery: 'mastered' }), /قرارداد/)
  assert.deepEqual(snapshot(), before)
  put(file, 'تغییر')
  assert.throws(() => review(full), /تغییر/)
  put(file, get(copy))
  put(copy, 'دستکاری')
  assert.throws(() => review(full), /شواهد/)
  put(copy, get(file))
  const saved = review(full)
  assert.equal(submit(saved).status, 'unchanged')
  assert.throws(() => review(full), /بررسی/)
  assert.equal(progress().mastery, 'unknown')
  assert.equal(progress().attempts, 1)
  assert.equal(get(file), 'پاسخ من')
  act(summary)
  assert.throws(() => send('finish-lesson', { confirmed: true, decision }), /هدف/)
  send('finish-lesson', { confirmed: true, decision: { status: 'skipped', reason: 'فرصت کافی نبود.' } })
  assert.equal(progress().status, 'skipped')
  dashboard(root)
  validate(root)
})

test('restoring the original answer after help cannot establish independence, reports and queue rebuild exactly', t => {
  const { root, act, ask, read, progress, answer, review, get, put, send } = fixture(t)
  ask('علت انتخاب؟')
  const first = answer('نظر اول')
  act({ kind: 'hint', level: 'H1', body: 'ترتیب مهم است؟' })
  review(report(first, 'partial'))
  assert.equal(read().review.hint, 'H0')
  review(report(answer('نظر دوم')))
  assert.equal(progress().mastery, 'assisted')
  review(report(answer('نظر اول')))
  assert.equal(progress().mastery, 'assisted')
  ask('علت انتخاب؟')
  review(report(answer('نظر سوم')))
  assert.equal(read().review.result, 'unknown')
  ask('یک موقعیت دیگر')
  review(report(answer('نظر اول')))
  assert.equal(read().review.result, 'unknown')
  const paths = [base + read().review.path, context + 'knowledge.md', context + 'weaknesses.md', context + 'review-queue.yaml']
  const values = paths.map(get)
  for (const path of paths) rmSync(join(root, path))
  assert.throws(() => validate(root), /نمای آموزش/)
  read()
  assert.deepEqual(paths.map(get), values)
  put(paths[0], 'یادداشت من\n' + get(paths[0]))
  send('pause')
  assert.match(get(paths[0]), /^یادداشت من/)
  dashboard(root)
  validate(root)
})

test('mock collects questions singly, delays all reports and returns to a pending confirmation', t => {
  const { act, ask, read, send, answer, review, get, root, progress } = fixture(t)
  act(summary)
  const origin = read().state
  ask('دلیل اول؟', 'mock')
  assert.throws(() => ask('دلیل دوم؟', 'mock'), /ابتدا پاسخ/)
  assert.throws(() => act({ kind: 'hint', level: 'H1', body: 'راهنمایی' }), /مصاحبه/)
  const a = answer('اول')
  const path = base + read().exercise.replace('exercise.md', 'review.md')
  ask('دلیل دوم؟', 'mock')
  send('pause')
  send('resume', { session_id: 'later' })
  const b = answer('دوم')
  assert.deepEqual(read().pending_mock, [a, b])
  assert.throws(() => review(report(b)), /ترتیب/)
  assert.throws(() => review(report(b), report(a)), /تلاش/)
  assert.ok(!existsSync(join(root, path)))
  const input = review(report(a, 'partial'), report(b))
  assert.equal(progress().mastery, 'unknown')
  assert.deepEqual(progress().objectives_met, [])
  assert.match(get(context + 'weaknesses.md'), /partial/)
  assert.throws(() => review(report(b)), /پایان/)
  assert.match(get(base + 'assessments/interviews/' + input.event_id + '.md'), new RegExp(a + '[\\s\\S]*' + b))
  assert.equal(progress().attempts, 2)
  send('return')
  assert.equal(read().state.awaiting_confirmation, origin.awaiting_confirmation)
  assert.equal(read().state.pending_question, origin.pending_question)
  dashboard(root)
  validate(root)
})

test('teaching interviews require immediate feedback, review can target a different lesson temporarily', t => {
  const { root, ask, act, answer, review, send, progress, read } = fixture(t)
  ask('سؤال یک', 'interview')
  const id = answer('دلیل اول')
  assert.throws(() => ask('سؤال دو', 'interview'), /ابتدا پاسخ/)
  review(report(id))
  assert.equal(read().state.stage, 'feedback')
  ask('سؤال دو', 'interview')
  review({ ...report(answer('دلیل دوم')), defense: 'تفاوت تصمیم و هزینه را توضیح داد.' })
  assert.equal(progress().mastery, 'proficient')
  send('return')
  act(summary)
  send('next-lesson', { change: { lesson_id: 'two' }, confirmed: true, decision })
  ask('یادآوری', 'review', { lesson_id: 'one' })
  assert.equal(read().state.lesson_id, 'one')
  review(report(answer('یادم نیست'), 'unmet'))
  send('return')
  assert.equal(progress().mastery, 'unknown')
  assert.equal(read().state.lesson_id, 'two')
  dashboard(root)
  validate(root)
})

test('Tehran dates, due items, priority, budget, overdue grouping and spaced transfer are deterministic', t => {
  assert.equal(localDate('2026-03-20T20:30:00Z'), '2026-03-21')
  const lessons = ['one', 'two', 'three', 'four', 'five', 'six'].map((id, i) => ({
    id, required: i > 0, objectives: [i === 2 ? 'two' : id]
  }))
  const progress = { lessons: Object.fromEntries(lessons.map(({ id }, i) => [id, {
    mastery: 'assisted', next_review: i === 5 ? '2026-03-22' : '2026-03-01'
  }])) }
  const due = suggestions({ lessons }, progress, '2026-03-20T20:30:00Z')
  assert.deepEqual(due.map(entry => entry.lesson_id), ['two', 'four', 'five'])
  assert.deepEqual(due[0].related, ['three'])
  assert.equal(due.reduce((n, entry) => n + entry.minutes, 0), 9)
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-20T20:30:00Z') })
  const { send, ask, answer, review, queue, progress: getProgress, read, act } = fixture(t)
  act({ kind: 'section', title: 'درس', question: 'چرا؟', depth: 'L3', body: 'توضیح' })
  assert.equal(queue()[0].due, '2026-03-23')
  assert.equal(read().actual_minutes, null)
  send('checkpoint', { actual_minutes: 12 })
  ask('اول')
  review(report(answer('اولین')))
  assert.equal(queue()[0].due, '2026-03-28')
  ask('دوم')
  review({ ...report(answer('دومین')), transfer: 'کاربرد در حوزه‌ای متفاوت' })
  assert.equal(getProgress().mastery, 'independent')
  assert.equal(queue()[0].due, '2026-04-04')
  t.mock.timers.tick(14 * 86400000)
  assert.equal(read().due[0].lesson_id, 'one')
  ask('سوم')
  review({ ...report(answer('سومین')), transfer: 'انتقال به موقعیت عملی جدید' })
  assert.equal(getProgress().mastery, 'mastered')
  assert.equal(queue()[0].due, '2026-05-04')
  assert.equal(read().actual_minutes, 12)
})

test('quick review has a single predeclared criterion and cannot grant mastery or completion', t => {
  const { root, act, answer, review, get, send, progress, read } = fixture(t)
  const question = 'چرا ترتیب فرق می‌کند؟'
  act({ kind: 'quick', minutes: 5, question, criteria: 'ذکر مثال' })
  const result = report(answer('۲ و ۱۰'))
  assert.throws(() => review(result), /معیار/)
  result.criteria[0].id = 'quick'
  review(result)
  assert.match(get(base + read().review.path), /ذکر مثال/)
  assert.equal(progress().mastery, 'unknown')
  send('return')
  act(summary)
  assert.throws(() => send('finish-lesson', { confirmed: true, decision }), /هدف/)
  dashboard(root)
  validate(root)
})

test('an unfinished aided prompt cannot be reissued as a fresh independent assessment', t => {
  const { ask, answer, act, send, review, read, progress } = fixture(t)
  ask('مسئله', 'review')
  act({ kind: 'hint', level: 'H5', requested: true, body: 'پاسخ کامل' })
  send('return')
  ask('مسئله')
  review(report(answer('پاسخ کامل')))
  assert.equal(read().review.result, 'unknown')
  assert.equal(progress().mastery, 'unknown')
})
