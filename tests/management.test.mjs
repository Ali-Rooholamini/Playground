import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, stringify } from 'yaml'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { learningFixture } from './course-fixture.mjs'
import { changeCourse } from '../scripts/lib/roadmap.mjs'
import { memory } from '../scripts/lib/memory.mjs'
import { validate } from '../scripts/lib/views.mjs'
import { checkpoint } from '../scripts/lib/session.mjs'

const base = 'courses/learn/'
const draft = '.playground/drafts/learn/roadmap.yaml'
const quick = { kind: 'quick', minutes: 5, question: 'دلیل چیست؟', criteria: 'ذکر دلیل' }

function manage(root, ...args) {
  const result = spawnSync(process.execPath, [join(import.meta.dirname, '../scripts/manage.mjs'), ...args],
    { cwd: root, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}

test('approved module move keeps answer, evidence, original notes and replay', t => {
  const { root, get, put, act, send, read, progress } = learningFixture(t)
  act(quick)
  const path = read().state.answer_path
  put(base + path, 'پاسخ من')
  send('answer')
  const original = read()
  const history = progress()
  const notes = base + 'modules/unit/lessons/one/notes.md'
  put(notes, 'دست‌نوشته')
  const roadmap = parse(get(base + 'roadmap.yaml'))
  const unit = roadmap.modules[0]
  unit.id = 'moved'
  unit.lessons[0].title = 'عنوان جدید'
  put(draft, stringify(roadmap))
  const args = ['course', '--course', 'learn']
  const plan = manage(root, ...args)
  assert.equal(plan.impact.exercise, 'step-2')
  assert.equal(plan.impact.diff[0].after.module, 'moved')
  assert.throws(() => changeCourse(root, 'learn', 'old'), /نسخه/)
  manage(root, ...args, '--revision', plan.revision)
  assert.deepEqual(read().state, original.state)
  assert.deepEqual(progress(), history)
  assert.equal(get(base + original.answer.snapshot), 'پاسخ من')
  assert.equal(get(notes), 'دست‌نوشته')
  validate(root)
})

test('old revision, removal of current lesson and cycles are refused, archived lesson remains searchable', t => {
  const { root, put, get, send, read } = learningFixture(t)
  const roadmap = parse(get(base + 'roadmap.yaml'))
  const lessons = roadmap.modules[0].lessons
  const preview = revision => changeCourse(root, 'learn', revision)
  const save = () => put(draft, stringify(roadmap))
  lessons.reverse()
  lessons[0].prerequisites = []
  save()
  const old = preview()
  assert.equal(old.impact.diff.length, 2)
  lessons[0].title = 'تغییر'
  save()
  assert.throws(() => preview(old.revision), /نسخه/)
  lessons[0].prerequisites = ['two']
  save()
  assert.throws(() => preview(), /چرخه/)
  lessons[0].prerequisites = []
  const current = lessons.pop()
  save()
  assert.throws(() => preview(), /جاری/)
  lessons.splice(0, 1, current)
  save()
  preview(preview().revision)
  assert.equal(parse(get(base + 'roadmap.yaml')).archive[0].id, 'two')
  for (const status of ['paused', 'completed', 'archived', 'active']) {
    const plan = changeCourse(root, 'learn', undefined, status)
    changeCourse(root, 'learn', plan.revision, status)
    if (status !== 'active') assert.throws(() => send('checkpoint'))
  }
  assert.equal(read().revision, 1)
  validate(root)
})

test('memory merges evidence, suppresses rejected duplicates and preserves manual notes', t => {
  const { root, put, get, send } = learningFixture(t)
  const input = '.playground/memory/test.yaml'
  const path = 'learning/preferences.md'
  put(path, 'یادداشت دستی')
  const propose = { id: 'short', text: 'مثال کوتاه', scope: 'preferences', evidence: { course_id: 'learn', event_id: 'step-1' } }
  function run(action, value) {
    put(input, stringify(value))
    return memory(root, action, input)
  }
  assert.equal(run('propose', propose).status, 'pending')
  assert.equal(run('propose', { ...propose, id: 'copy' }).id, 'short')
  assert.throws(() => run('decide', { id: 'short', status: 'accepted' }))
  run('decide', { id: 'short', status: 'rejected', confirmed: true })
  assert.equal(run('propose', { ...propose, id: 'copy' }).status, 'rejected')
  assert.equal(get(path), 'یادداشت دستی')
  propose.evidence.event_id = send('checkpoint').event_id
  run('propose', { ...propose, id: 'fresh' })
  const decision = { id: 'fresh', status: 'accepted', confirmed: true, correction: 'اول یک مثال کوتاه' }
  run('decide', decision)
  run('decide', decision)
  assert.deepEqual(manage(root, 'memory', 'list').map(i => i.status), ['rejected', 'accepted'])
  assert.match(get(path), /^یادداشت دستی[\s\S]*اول یک مثال کوتاه/)
  assert.equal(get(path).split('مثال کوتاه').length, 2)
  validate(root)
})

test('side discussion stores origin and returns to a pending question across resume', t => {
  const { root, get, send, read } = learningFixture(t, 'book', true)
  send('checkpoint', { change: { stage: 'awaiting-confirmation', awaiting_confirmation: true, pending_question: 'عبور؟' } })
  const origin = read().state
  const side_topic = { topic: 'مقایسه', reason: 'درخواست کاربر', depth: 'L4', priority: 2 }
  send('checkpoint', { side_topic })
  assert.equal(read().state.awaiting_confirmation, true)
  const saved = read().state
  send('enter', { side_topic })
  assert.deepEqual(read().state.return_to, saved)
  send('return')
  assert.equal(read().state.pending_question, origin.pending_question)
  assert.equal(read().state.awaiting_confirmation, true)
  assert.match(get(base + 'context/backlog.md'), /مقایسه[\s\S]*عبور؟/)
  validate(root)
})

test('cross-course evidence is checked without transferring mastery', t => {
  const { root, get, put, draft, read, progress, send } = learningFixture(t)
  const { invoke } = draft('other')
  const plan = invoke('draft')
  invoke('approve', plan.revision)
  invoke('create', plan.revision)
  function record(expected_revision, action, options = {}) {
    checkpoint(root, { schema_version: 1, course_id: 'other', session_id: 'another', event_id: 'proof-' + expected_revision,
      expected_revision, action, result: 'توضیح', ...options })
  }
  record(0, 'start', { change: { lesson_id: 'one' } })
  record(1, 'checkpoint', { activity: quick })
  put('courses/other/modules/unit/lessons/one/exercises/proof-1/answer.md', 'پاسخ')
  record(2, 'answer')
  const reference = { course_id: 'other', lesson_id: 'one', event_id: 'proof-2' }
  const before = progress()
  assert.throws(() => send('checkpoint', { reference: { ...reference, lesson_id: 'two' } }), /شاهد/)
  send('checkpoint', { reference })
  assert.deepEqual(progress(), before)
  assert.match(get(base + 'context/decisions.md'), /other · one · proof-2/)
  put('courses/other/modules/unit/lessons/one/exercises/proof-1/attempts/proof-2/answer.md', 'تغییر')
  assert.throws(() => validate(root), /شاهد/)
})

test('removing a studied lesson archives the same ID and replays its progress and content', t => {
  const { root, get, put, send, act, progress, read } = learningFixture(t)
  act({ kind: 'summary', body: 'مرور', review: 'مرور بعدی' })
  send('next-lesson', { confirmed: true, change: { lesson_id: 'two' },
    decision: { status: 'skipped', reason: 'فرصت کافی نبود.' } })
  const prior = progress()
  const path = base + 'modules/unit/lessons/one/summary.md'
  const text = get(path)
  const roadmap = parse(get(base + 'roadmap.yaml'))
  const lessons = roadmap.modules[0].lessons
  lessons.shift()
  lessons[0].prerequisites = []
  lessons[0].project_checkpoint = 'مرحلهٔ جدید'
  put(draft, stringify(roadmap))
  const plan = changeCourse(root, 'learn')
  changeCourse(root, 'learn', plan.revision)
  assert.equal(read().state.lesson_id, 'two')
  assert.deepEqual(progress(), prior)
  assert.equal(get(path), text)
  assert.equal(parse(get(base + 'roadmap.yaml')).archive[0].id, 'one')
  validate(root)
})
