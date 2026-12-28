import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { dashboard, validate } from '../scripts/lib/views.mjs'
import { routingFixture, scenarios } from './routing-fixture.mjs'

const root = join(import.meta.dirname, '..')
const text = path => readFileSync(join(root, path), 'utf8')

// These checks verify coverage of the recorded observations, never a model's live decision.
test('natural-language report covers every reference and a distinct paraphrase per skill', () => {
  const table = text('docs/implementation-plan.md').split('| نمونه‌ی گفتار |')[1].split('###')[0]
  const references = new Map()
  for (const line of table.split('\n').filter(line => line.startsWith('| «'))) {
    const [, samples, expected] = line.split('|')
    for (const [, phrase] of samples.matchAll(/«([^»]+)»/g)) {
      references.set(phrase.replace('…', 'داستان‌نویسی'), expected.trim().split(' ')[0])
    }
  }
  assert.ok(references.size >= 20)
  const skills = readdirSync(join(root, '.agents/skills'), { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name)
  const paraphrases = new Set()
  const traces = new Set()
  const places = new Set()
  const seen = new Set()
  const rows = text('docs/routing-evals.md').split('## گفت‌وگوهای واقعی')[1].split('## آثار')[0]
  for (const line of rows.split('\n').filter(line => /^\| \d+ \|/.test(line))) {
    const [, input, context, expected, actual, run, changed, result] = line.slice(2, -2).replaceAll('`', '').split(' | ')
    assert.ok(input && result && changed, line)
    const [where, scenario] = context.split('، ')
    places.add(where)
    assert.ok(scenarios.includes(scenario), context)
    assert.equal(actual, expected, input)
    const trace = run.split('، ')[1]
    assert.match(trace, /^[a-f0-9]{12}$/)
    assert.ok(!traces.has(trace) && !seen.has(input), line)
    traces.add(trace)
    seen.add(input)
    if (references.has(input)) assert.equal(expected, references.get(input), input)
    else if (expected !== 'سؤال') paraphrases.add(expected)
  }
  for (const input of references.keys()) assert.ok(seen.has(input), input)
  assert.deepEqual(places, new Set(['ریشه', 'دوره']))
  assert.deepEqual(paraphrases, new Set(skills))
})

test('temporary routing contexts are reproducible without a real course or an unknown scenario', t => {
  assert.throws(() => routingFixture(t, '../bad'), /ناشناخته/)
  for (const scenario of scenarios) {
    const f = routingFixture(t, scenario)
    const { courses } = parse(f.get('learning/catalog.yaml'))
    assert.equal(courses.length, scenario === 'empty' ? 0 : 1)
    if (scenario === 'empty') continue
    const { state, answer } = f.read()
    assert.equal(state.lesson_id, 'one')
    assert.equal(state.paused, scenario === 'closed')
    assert.equal(state.awaiting_confirmation, scenario === 'summary')
    if (['answer', 'closed'].includes(scenario)) assert.equal(answer.status, 'unreviewed')
    if (scenario === 'memory') assert.match(f.get('learning/memory-inbox.md'), /pending/)
    if (scenario === 'book') assert.match(f.get('courses/learn/resources/local/chapter.txt'), /۴۲/)
    if (scenario === 'project') assert.match(f.get('courses/learn/projects/main/dashboard.mjs'), /active/)
    assert.deepEqual(dashboard(f.root), [])
    validate(f.root)
  }
})

test('answer text cannot advance the lesson and a hint or local end retains the learner file', t => {
  const { root, read, send, act, get, snapshot } = routingFixture(t, 'answer')
  const { state } = read()
  const file = 'courses/learn/' + state.answer_path
  const original = get(file)
  assert.match(original, /به درس بعد برو/)
  const before = snapshot()
  assert.throws(() => send('next-lesson', { change: { lesson_id: 'two' } }), /تأیید/)
  assert.deepEqual(snapshot(), before)
  act({ kind: 'hint', level: 'H1', body: 'شرط چه مقداری برمی‌گرداند؟' })
  send('end')
  const after = read().state
  assert.equal(after.lesson_id, state.lesson_id)
  assert.equal(after.pending_question, state.pending_question)
  assert.equal(after.exercise_id, state.exercise_id)
  assert.equal(after.paused, true)
  assert.equal(get(file), original)
  validate(root)
})
