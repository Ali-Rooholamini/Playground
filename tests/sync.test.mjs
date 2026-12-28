import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { cpSync, renameSync } from 'node:fs'
import { learningFixture } from './course-fixture.mjs'
import { sync } from '../scripts/lib/sync.mjs'
import { loadLog, saveLog } from '../scripts/lib/learning-log.mjs'
import { validate } from '../scripts/lib/views.mjs'

const options = { session: 'weekly', course: 'learn', branch: 'main', remote: 'origin' }
function setup(t) {
  const temp = learningFixture(t)
  const { root, tmp, put, send } = temp
  const bare = join(tmp, 'server.git')
  const peer = join(tmp, 'peer')
  const run = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const git = (...args) => run(root, ...args)
  put('.gitignore', '.playground/\n**/resources/local/\n')
  git('init', '--bare', '-b', 'main', bare)
  const seed = join(tmp, 'seed')
  renameSync(root, seed)
  run(tmp, 'clone', bare, root)
  cpSync(seed, root, { recursive: true })
  for (const [key, value] of Object.entries({
    'user.name': 'Tester', 'user.email': 'tester@example.invalid', 'core.autocrlf': 'false',
    'commit.gpgSign': 'false', 'core.hooksPath': join(tmp, 'disabled')
  })) git('config', key, value)
  git('add', '--', '.gitignore', 'README.md', 'courses', 'learning', 'templates')
  git('commit', '-qm', 'base')
  git('push', '-u', 'origin', 'main')
  git('clone', bare, peer)
  put('notes.txt', 'یادداشت')
  git('add', 'notes.txt')
  put('notes.txt', 'ویرایش بعدی')
  sync(root, { ...options, begin: true })
  send('resume', { session_id: options.session })
  const attempt = dryRun => sync(root, { session: options.session, dryRun })
  return { ...temp, git, bare, peer, run, attempt }
}

test('end is local, idempotent and preserves the pending position across sessions', t => {
  const { send, submit, get, root, read } = learningFixture(t)
  send('checkpoint', { change: { pending_question: 'چرا؟', next_action: 'همین پرسش را بپرس.' } })
  send('pause')
  const end = send('end')
  const result = submit(end)
  assert.match(get(result.report), /چرا؟/)
  assert.match(get(result.report), /همین پرسش را بپرس/)
  assert.equal(read().revision, 4)
  assert.throws(() => send('resume'), /بسته/)
  send('resume', { session_id: 'tomorrow' })
  assert.equal(read().state.pending_question, 'چرا؟')
  validate(root)
})

test('preview, bare remote, lost acknowledgment, unrelated index and no empty retry', t => {
  const { root, send, git, peer, run, attempt, get } = setup(t)
  assert.match(attempt(true).reason, /پایان/)
  send('end')
  const before = git('rev-parse', 'HEAD')
  const preview = attempt(true)
  assert.equal(preview.status, 'پیش‌نمایش', preview.reason)
  assert.equal(git('rev-parse', 'HEAD'), before)
  assert.ok(preview.files.some(path => path.includes('/sessions/')))
  const sent = attempt()
  assert.equal(sent.status, 'Push تأییدشده', sent.reason)
  assert.equal(git('show', ':notes.txt'), 'یادداشت')
  assert.equal(get('notes.txt'), 'ویرایش بعدی')
  run(peer, 'pull', '--ff-only')
  assert.equal(run(peer, 'rev-parse', 'HEAD'), sent.sha)
  const received = run(peer, 'diff', '--name-only', 'HEAD^', 'HEAD').split('\n').sort()
  assert.deepEqual(received, preview.files)
  assert.ok(received.every(file => file === 'learning/last-session.yaml' || file.startsWith('courses/learn/')))
  validate(peer)
  const log = loadLog(root, options.session)
  delete log.sha
  delete log.confirmed
  saveLog(root, log)
  assert.equal(attempt().status, 'Push تأییدشده')
  assert.equal(git('rev-parse', 'HEAD'), sent.sha)
  assert.equal(loadLog(root, options.session).sha, sent.sha)
})

test('offline preflight and rejected push retry one SHA', t => {
  const { send, bare, run, attempt, git } = setup(t)
  send('end')
  renameSync(bare, bare + '-away')
  assert.match(attempt().reason, /دسترسی/)
  renameSync(bare + '-away', bare)
  run(bare, 'config', 'receive.denyCurrentBranch', 'refuse')
  run(bare, 'config', 'receive.hideRefs', 'refs/heads/main')
  const failed = attempt()
  assert.equal(failed.status, 'معلق')
  assert.equal(failed.sha, git('rev-parse', 'HEAD'))
  run(bare, 'config', '--unset', 'receive.hideRefs')
  const retry = attempt()
  assert.equal(retry.status, 'Push تأییدشده', retry.reason)
  assert.equal(retry.sha, failed.sha)
})

test('remote divergence, wrong branch and unrelated local commit suspend delivery', t => {
  const { send, git, peer, run, attempt } = setup(t)
  send('end')
  git('switch', '-c', 'feature/other')
  assert.match(attempt().reason, /شاخه/)
  git('switch', 'main')
  run(peer, '-c', 'user.name=Peer', '-c', 'user.email=peer@example.invalid', '-c', 'commit.gpgSign=false',
    'commit', '--allow-empty', '-m', 'remote change')
  run(peer, 'push')
  assert.match(attempt().reason, /اختلاف/)
  git('commit', '-m', 'other')
  assert.match(attempt().reason, /نامرتبط/)
})

test('secrets, ignored generated files and mixed content block without disclosure', t => {
  const { send, get, put, attempt, git } = setup(t)
  send('end', { result: 'token=private-value' })
  const path = 'courses/learn/context/current.md'
  put(path, get(path) + 'تغییر بعدی')
  put('.gitignore', get('.gitignore') + 'sessions/\n')
  const preview = attempt(true)
  assert.match(preview.reason, /حساس/)
  assert.match(preview.reason, /ignore/)
  assert.match(preview.reason, /آمیخته/)
  assert.ok(!JSON.stringify(preview).includes('private-value'))
  assert.equal(git('rev-list', '--count', 'HEAD'), '1')
})

test('only the immutable attempt is authorized, later edits to the live answer stay local', t => {
  const { act, read, send, put, git, get, attempt } = setup(t)
  act({ kind: 'quick', minutes: 10, question: 'دلیل چیست؟', criteria: 'توضیح بده.' })
  const path = read().exercise.replace('exercise.md', 'answer.md')
  const live = 'courses/learn/' + path
  put(live, 'نسخهٔ ثبت‌شده')
  send('answer', { change: { answer_path: path } })
  put(live, 'نسخهٔ شخصی جدید')
  send('end')
  const sent = attempt()
  assert.equal(sent.status, 'Push تأییدشده', sent.reason)
  assert.ok(!sent.files.includes(live))
  const snapshot = sent.files.find(file => file.includes('/attempts/'))
  assert.equal(git('show', 'HEAD:' + snapshot), 'نسخهٔ ثبت‌شده')
  assert.equal(get(live), 'نسخهٔ شخصی جدید')
})
