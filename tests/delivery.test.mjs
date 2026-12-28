import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dashboard, validate } from '../scripts/lib/views.mjs'
import { routingFixture } from './routing-fixture.mjs'

const text = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('README opens the first-course instructions and links to setup and troubleshooting', () => {
  const readme = text('README.md').split('<!-- catalog:start -->')[0]
  assert.ok(readme.includes('](docs/start-here.md)'))
  assert.ok(readme.includes('](docs/troubleshooting.md)'))
  const guide = text('docs/start-here.md')
  const target = readme.match(/\[اولین دوره\]\(docs\/start-here\.md#([^)]+)\)/)
  assert.ok(target)
  assert.equal(target[1], 'اولین-دوره')
  const section = guide.split(/^## اولین دوره\r?$/m)[1]?.split(/^## /m)[0]
  assert.ok(section?.includes('](create-course.md)'))
  assert.match(section, /تأیید/)
})

test('after 60 days a diagnostic assessment returns to the same unreviewed code and pending question', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-01T10:00:00+03:30') })
  const { root, read, get, put, send, act, snapshot } = routingFixture(t, 'answer')
  const { state, answer } = read()
  const file = 'courses/learn/' + answer.path
  const original = get(file)
  send('end')
  const before = snapshot()
  t.mock.timers.tick(60 * 86400000)
  const resumed = read()
  assert.deepEqual(resumed.due.map(item => item.lesson_id), [state.lesson_id])
  assert.deepEqual(resumed.answer, answer)
  assert.deepEqual(snapshot(), before)
  send('resume', { session_id: 'after-break' })
  act({
    kind: 'exercise', mode: 'assessment', question: 'تابعی که return ندارد چه برمی‌گرداند؟',
    answer_file: 'answer.md', expected: 'مقدار بازگشتی', constraints: 'بدون اجرای کد',
    rubric: [{ id: 'value', objective: 'توضیح دلیل', criterion: 'مقدار دقیق را مشخص کن.' }]
  })
  const diagnostic = read()
  assert.equal(diagnostic.state.return_to.exercise_id, state.exercise_id)
  put('courses/learn/' + diagnostic.answer.path, 'null')
  const attempt = send('answer')
  send('review', { reports: [{
    attempt_id: attempt.event_id, reviewer: 'teacher', tests: 'مقایسه با مقدار بازگشتی',
    criteria: [{
      id: 'value', outcome: 'unmet', reference: 'سطر اول', priority: 'high', confidence: 'high',
      finding: 'مقدار درست undefined است.', hint: 'مقدار بازگشتی ضمنی را مرور کن.'
    }],
    unchecked: ['اجرای کد'], next_test: 'مقدار شرط فیلتر را در یک مثال دیگر پیش‌بینی کن.'
  }] })
  send('return')
  const restored = read()
  assert.equal(restored.state.session_id, 'after-break')
  for (const key of ['lesson_id', 'mode', 'stage', 'exercise_id', 'pending_question', 'awaiting_confirmation']) {
    assert.equal(restored.state[key], state[key])
  }
  assert.deepEqual(restored.answer, answer)
  assert.equal(restored.answer.status, 'unreviewed')
  assert.equal(restored.review.attempt_id, attempt.event_id)
  assert.equal(get(file), original)
  dashboard(root)
  validate(root)
})
