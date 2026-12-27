import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, utimesSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { parse, stringify } from 'yaml'
import { withLock } from '../scripts/lib/files.mjs'
import { checkpoint, resume } from '../scripts/lib/session.mjs'
import { dashboard, validate } from '../scripts/lib/views.mjs'
import { workspace } from './course-fixture.mjs'

const repo = resolve(import.meta.dirname, '..')
const base = 'courses/code/'
const lesson = 'modules/unit/lessons/one/'
const exercise = lesson + 'exercises/sort/'
const answer = exercise + 'answer.js'
const context = base + 'context/'
const pointer = 'learning/last-session.yaml'
const request = (revision, action, changes = {}) => ({
  schema_version: 1, course_id: 'code', session_id: 'today', event_id: 'event-' + (revision + 1),
  expected_revision: revision, action, result: 'نتیجهٔ ثبت', ...changes
})
const start = request(0, 'start', { change: { lesson_id: 'one' } })
const task = request(1, 'checkpoint', {
  change: {
    stage: 'awaiting-answer', mode: 'exercise', exercise_id: 'sort', answer_path: answer,
    pending_question: 'چرا ترتیب مهم است؟', next_action: 'همین تمرین را ادامه بده.'
  }
})

function fixture(t) {
  const temp = workspace(t)
  const { root, put, draft } = temp
  function install(id, type) {
    const { invoke } = draft(id, type)
    const { revision } = invoke('draft')
    invoke('approve', revision)
    invoke('create', revision)
  }
  install('code', 'project')
  put(base + exercise + 'exercise.md', 'ترتیب را توضیح بده.')
  put(base + lesson + 'notes.md', 'فقط برای من')
  put('learning/preferences.md', 'ترجیح تأییدشده')
  const record = input => checkpoint(root, input)
  function practice() {
    record(start)
    record(task)
    put(base + answer, 'پاسخ اول')
  }
  return { ...temp, install, record, practice }
}

test('fresh processes resume the saved file and pending question from root and nested lesson', t => {
  const { root, put, get, install } = fixture(t)
  install('book', 'book')
  for (const name of ['scripts', 'schemas', 'package.json']) cpSync(join(repo, name), join(root, name), { recursive: true })
  symlinkSync(join(repo, 'node_modules'), join(root, 'node_modules'), 'junction')
  const nested = join(root, base, exercise)
  function run(cwd, action, ...args) {
    const command = process.env.npm_execpath
      ? [process.env.npm_execpath, '--silent', 'run', action, '--', ...args]
      : [join(root, 'scripts/session.mjs'), action, ...args]
    const result = spawnSync(process.execPath, command, { cwd, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  const commit = input => {
    const file = '.playground/checkpoints/' + input.event_id + '.yaml'
    put(file, stringify(input))
    return run(root, 'checkpoint', '--input', file)
  }
  assert.equal(run(root, 'resume', '--course', 'code').revision, 0)
  assert.equal(commit(start).revision, 1)
  assert.equal(commit(task).revision, 2)
  // The checkpoint process has exited. Only the learner saves a file, with no pause or end command.
  const source = 'const list = [2, 1]\r\n// ادامه دارد'
  put(base + answer, source)
  const report = run(root, 'resume')
  assert.equal(report.state.stage, 'awaiting-answer')
  assert.equal(report.state.pending_question, task.change.pending_question)
  assert.equal(report.state.next_action, task.change.next_action)
  assert.equal(report.answer.status, 'unreviewed')
  assert.equal(get(base + report.answer.path), source)
  assert.equal(get(base + report.exercise), 'ترتیب را توضیح بده.')
  assert.deepEqual(run(nested, 'resume'), report)
  assert.equal(commit({ ...start, course_id: 'book' }).revision, 1)
  assert.equal(run(root, 'resume').course_id, 'book')
  assert.deepEqual(run(nested, 'resume'), report)
  assert.equal(run(nested, 'resume', '--course', 'book').course_id, 'book')
  assert.equal(parse(get(pointer)).course_id, 'book')
  assert.equal(get(base + lesson + 'notes.md'), 'فقط برای من')
  assert.equal(get('learning/preferences.md'), 'ترجیح تأییدشده')
  assert.equal(get(base + answer), source)
  assert.deepEqual(dashboard(root), [])
  assert.deepEqual(dashboard(root), [])
  validate(root)
})

test('interruption after event commit, stale state, progress and pointer recover exactly once', t => {
  const { root, record, snapshot, get, put } = fixture(t)
  record(start)
  const current = context + 'current.md'
  rmSync(join(root, current))
  mkdirSync(join(root, current))
  assert.throws(() => record(task), /رویداد ثبت شده/)
  assert.equal(readdirSync(join(root, context, 'events')).length, 2)
  rmSync(join(root, current), { recursive: true })
  for (const path of [context + 'state.yaml', context + 'progress.yaml', pointer]) put(path, 'خراب')
  assert.throws(() => validate(root))
  const report = resume(root)
  assert.equal(report.revision, 2)
  assert.equal(report.answer.status, 'waiting')
  assert.equal(parse(get(pointer)).event_id, task.event_id)
  assert.equal(parse(get(context + 'progress.yaml')).lessons.one.status, 'practicing')
  assert.ok(get(current).split('\n').length < 80)
  assert.match(get(current), /چرا ترتیب/)
  const before = snapshot()
  assert.equal(record(start).status, 'unchanged')
  assert.equal(record(task).status, 'unchanged')
  assert.throws(() => record({ ...task, result: 'متفاوت' }), /تعارض/)
  assert.deepEqual(resume(root), report)
  assert.deepEqual(snapshot(), before)
  validate(root)
})

test('snapshot, changed and missing evidence never overwrite the live answer or imply mastery', t => {
  const { root, practice, get, put, record } = fixture(t)
  practice()
  record(request(2, 'answer'))
  const copy = base + resume(root).answer.snapshot
  assert.equal(get(copy), 'پاسخ اول')
  put(base + answer, 'تلاش دیگر')
  assert.throws(() => record(request(3, 'review')), /تغییر/)
  put(base + answer, 'پاسخ اول')
  record(request(3, 'review'))
  assert.equal(resume(root).answer.status, 'reviewed')
  const later = new Date(Date.now() + 5000)
  utimesSync(join(root, base, answer), later, later)
  assert.equal(resume(root).answer.status, 'unreviewed')
  assert.match(resume(root).next_action, /نسخهٔ جدید/)
  put(base + answer, 'پاسخ دوم')
  assert.equal(resume(root).answer.status, 'unreviewed')
  assert.equal(get(copy), 'پاسخ اول')
  record(request(4, 'answer'))
  const snapshot = resume(root).answer.snapshot
  put(base + snapshot, 'دستکاری')
  assert.equal(resume(root).answer.status, 'unknown')
  assert.throws(() => validate(root), /شواهد/)
  rmSync(join(root, base, snapshot))
  const report = resume(root)
  assert.equal(report.evidence_status, 'unknown')
  assert.deepEqual(report.missing, [snapshot])
  assert.equal(get(base + answer), 'پاسخ دوم')
  assert.equal(existsSync(join(root, base, snapshot)), false)
  const progress = parse(get(context + 'progress.yaml')).lessons.one
  assert.equal(progress.mastery, 'unknown')
  assert.equal(progress.attempts, 2)
  assert.throws(() => record(request(5, 'review')), /شواهد/)
})

test('course lock, lost revision and competing answers preserve both versions', t => {
  const { root, practice, get, put, record } = fixture(t)
  practice()
  withLock(root, 'course-code', () => assert.throws(() => record(request(2, 'answer')), /قفل/))
  const second = exercise + 'other.js'
  put(base + second, 'پاسخ هم‌زمان')
  const first = request(2, 'answer')
  record(first)
  const competing = request(2, 'answer', { event_id: 'competing', change: { answer_path: second } })
  assert.throws(() => record(competing), /تعارض نسخه/)
  const folder = '.playground/conflicts/code/'
  assert.equal(get(folder + readdirSync(join(root, folder))[0]), 'پاسخ هم‌زمان')
  assert.equal(get(base + resume(root).answer.snapshot), 'پاسخ اول')
  assert.equal(resume(root).revision, 3)
  record({ ...competing, expected_revision: 3 })
  assert.equal(get(base + resume(root).answer.snapshot), 'پاسخ هم‌زمان')
  assert.equal(get(base + answer), 'پاسخ اول')
  assert.equal(get(base + second), 'پاسخ هم‌زمان')
  validate(root)
})

test('parallel CLI writers admit one event and keep both learner files intact', async t => {
  const { root, practice, get, put } = fixture(t)
  practice()
  const paths = [exercise + 'left.js', exercise + 'right.js']
  const results = await Promise.all(paths.map((path, i) => new Promise((resolveResult, reject) => {
    put(base + path, 'نسخه ' + i)
    const file = '.playground/checkpoints/race-' + i + '.yaml'
    put(file, stringify(request(2, 'answer', { event_id: 'race-' + i, change: { answer_path: path } })))
    const child = spawn(process.execPath, [join(repo, 'scripts/session.mjs'), 'checkpoint', '--input', file], { cwd: root })
    let message = ''
    child.stderr.setEncoding('utf8').on('data', chunk => { message += chunk })
    child.on('error', reject)
    child.on('close', status => resolveResult({ status, message }))
  })))
  assert.deepEqual(results.map(r => r.status).sort(), [0, 1])
  assert.match(results.find(r => r.status).message, /قفل|تعارض نسخه/)
  const winner = results.findIndex(r => r.status === 0)
  const report = resume(root)
  assert.equal(report.revision, 3)
  assert.equal(report.answer.path, paths[winner])
  assert.equal(get(base + report.answer.snapshot), 'نسخه ' + winner)
  for (const [i, path] of paths.entries()) assert.equal(get(base + path), 'نسخه ' + i)
  validate(root)
})

test('shared pointer lock fails after commit and replay repairs it without a second event', t => {
  const { root, record, put, get } = fixture(t)
  withLock(root, 'last-session', () => assert.throws(() => record(start), /رویداد ثبت شده.*قفل/))
  assert.equal(existsSync(join(root, pointer)), false)
  put(context + 'events/.00000000-0000-0000-0000-000000000000.tmp', 'unfinished')
  assert.equal(record(start).status, 'unchanged')
  assert.equal(parse(get(pointer)).revision, 1)
  assert.equal(resume(root).revision, 1)
  validate(root)
})

test('temporary mode, course switch, explicit pause and return preserve confirmation and resource position', t => {
  const { root, install, record, put } = fixture(t)
  install('book', 'book')
  record(start)
  const change = {
    stage: 'awaiting-confirmation', awaiting_confirmation: true, mode: 'resource',
    pending_question: 'بریم درس بعدی؟', resource_cursor: { resource_id: 'source', position: 'صفحهٔ ۴۲' }
  }
  record(request(1, 'checkpoint', { change }))
  const before = resume(root).state
  record(request(2, 'enter', { change: { mode: 'discussion', stage: 'activity' } }))
  record(request(3, 'switch'))
  record({ ...start, course_id: 'book' })
  assert.equal(resume(root).course_id, 'book')
  assert.deepEqual(resume(root, 'code').state.return_to, before)
  record(request(4, 'resume'))
  record(request(5, 'return'))
  record(request(6, 'pause'))
  assert.equal(resume(root).state.paused, true)
  assert.throws(() => record(request(7, 'checkpoint')), /resume/)
  record(request(7, 'resume', { session_id: 'tomorrow' }))
  const state = resume(root).state
  for (const key of Object.keys(change)) assert.deepEqual(state[key], change[key])
  const next = request(8, 'next-lesson', { session_id: 'tomorrow', change: { lesson_id: 'two' } })
  assert.throws(() => record(next), /تأیید/)
  assert.throws(() => record({ ...next, action: 'checkpoint' }), /تأیید/)
  put(base + 'modules/unit/lessons/two/lesson.md', 'دوم')
  record({ ...next, confirmed: true })
  assert.equal(resume(root).state.lesson_id, 'two')
  validate(root)
})

test('invalid paths, junctions, unsafe changes, malformed CLI and broken event chains fail safely', t => {
  const { root, tmp, record, get, put } = fixture(t)
  const invoke = (...args) => spawnSync(process.execPath, [join(repo, 'scripts/session.mjs'), ...args], { cwd: root })
  for (const args of [
    ['resume'], ['resume', '--course', '../code'], ['resume', '--course', 'code', '--course', 'other'],
    ['checkpoint', '--input', '../request.yaml'], ['checkpoint', '--input', 'learning/last-session.yaml'],
    ['checkpoint', '--input', join(root, 'request.yaml')], ['checkpoint', '--course', 'code']
  ]) assert.equal(invoke(...args).status, 1)
  for (const changes of [
    { course_id: '../demo' }, { schema_version: 2 }, { event_id: 'nul' }, { mastery: 'mastered' },
    { change: { lesson_id: 'two' } }, { change: { lesson_id: 'one', relevant_paths: ['../private'] } },
    { change: { lesson_id: 'one', resource_cursor: { resource_id: 'absent', position: '۴۲' } } }
  ]) assert.throws(() => record({ ...start, ...changes }))
  const outside = join(tmp, 'outside')
  mkdirSync(outside)
  symlinkSync(outside, join(root, base, 'context'), 'junction')
  assert.throws(() => record(start), /پیوند/)
  assert.deepEqual(readdirSync(outside), [])
  rmSync(join(root, base, 'context'))
  record(start)
  for (const path of ['../answer', 'C:\\private', 'notes.md', exercise + 'exercise.md']) {
    assert.throws(() => record({ ...task, change: { ...task.change, answer_path: path } }), /مسیر/)
  }
  record(task)
  const path = context + 'events/event-2.yaml'
  const event = parse(get(path))
  event.checkpoint.expected_revision = 8
  put(path, stringify(event))
  assert.throws(() => resume(root), /زنجیره/)
  assert.throws(() => validate(root), /زنجیره/)
})

test('legacy progress is retained and a snapshot without an event is never progress', t => {
  const { root, put, get, practice, record } = fixture(t)
  const legacy = {
    status: 'completed', mastery: 'independent', objectives_met: ['توضیح دلیل'], evidence: ['proof.md'],
    attempts: 2, max_hint: 'H0', last_studied: null, next_review: null, review_reason: null, actual_minutes: 25
  }
  put(base + 'proof.md', 'شاهد قدیمی')
  const progress = context + 'progress.yaml'
  put(progress, stringify({ schema_version: 1, lessons: { two: legacy } }))
  dashboard(root)
  validate(root)
  practice()
  const orphan = base + exercise + 'attempts/event-3/answer.js'
  put(orphan, 'محتوای ناتمام')
  assert.throws(() => record(request(2, 'answer')), /بازنویسی/)
  assert.equal(get(orphan), 'محتوای ناتمام')
  rmSync(join(root, progress))
  assert.equal(resume(root).revision, 2)
  const { lessons } = parse(get(progress))
  assert.deepEqual(lessons.two, legacy)
  assert.equal(lessons.one.attempts, 0)
  validate(root)
})
