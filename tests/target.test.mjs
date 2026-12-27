import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  rmSync, symlinkSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'playground-target-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const script = join(root, 'scripts', 'target.mjs')
  mkdirSync(join(root, 'scripts'))
  copyFileSync(new URL('../scripts/target.mjs', import.meta.url), script)
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' })
  return { root, run }
}

test('به خود Playground فیلتر دوره اضافه کن', t => {
  const { run } = fixture(t)
  for (const path of ['scripts/dashboard.mjs', 'templates/course/defaults.yaml',
    '.agents/skills/implement-feature/SKILL.md', 'package.json']) {
    const result = run(path)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout.trim(), 'development', path)
  }
})

test('به داشبورد تمرینم فیلتر اضافه کنیم — پروژه و پاسخ کاربر حفظ می‌شوند', t => {
  const { root, run } = fixture(t)
  const exercise = 'courses/demo/modules/m/lessons/l/exercises/e'
  mkdirSync(join(root, exercise), { recursive: true })
  const answer = join(root, exercise, 'answer.js')
  writeFileSync(answer, '// پاسخ من')
  const before = readdirSync(root, { recursive: true })
  const project = 'courses/demo/projects/main/scripts/dashboard.mjs'
  for (const path of [project, project.replaceAll('/', '\\'), exercise + '/answer.js', project]) {
    const result = run(path)
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout.trim(), 'learning', path)
  }
  assert.deepEqual(readdirSync(root, { recursive: true }), before)
  assert.equal(readFileSync(answer, 'utf8'), '// پاسخ من')
})

test('rejects unknown, ambiguous, absolute and escaping paths', t => {
  const { root, run } = fixture(t)
  mkdirSync(join(root, 'scripts', 'lib'))
  for (const args of [[], ['scripts/a', 'courses/demo/b'], ['random/file'], ['courses'], ['scripts/lib'],
    ['/scripts/a'], ['C:\\scripts\\a'], ['courses/demo/../../scripts/a'],
    ['scripts\\..\\courses\\demo'], ['scripts//a'], ['scripts/*.mjs'], ['scripts/target.mjs/file']]) {
    const result = run(...args)
    assert.equal(result.status, 1, args.join(' '))
    assert.equal(result.stdout, '')
    assert.ok(result.stderr.trim())
  }
})

test('a symlink cannot turn a learning path into an infrastructure target', t => {
  const { root, run } = fixture(t)
  mkdirSync(join(root, 'courses', 'demo'), { recursive: true })
  symlinkSync(join(root, 'courses', 'demo'), join(root, 'scripts', 'link'), 'junction')
  const result = run('scripts/link/answer.js')
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, /پیوند/)
})
