import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('root tools run on Node 24 LTS', () => {
  assert.equal(process.versions.node.split('.')[0], '24')
  assert.ok(process.release.lts)
})

test('Git excludes private and generated files at root and three levels deep', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'playground-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })
  git('init', '-q')
  copyFileSync(new URL('../.gitignore', import.meta.url), join(cwd, '.gitignore'))
  const excluded = [
    'node_modules', '.pnpm-store', '.yarn/cache', 'dist', 'build', '.nuxt',
    '.next', '.output', 'coverage', 'playwright-report', 'test-results',
    '.venv', '__pycache__', '.cache', 'resources/local', '.playground'
  ].map(dir => dir + '/file')
  excluded.push('debug.log', 'app.tsbuildinfo', '.env', '.env.local', '.DS_Store', 'Thumbs.db', 'Desktop.ini')
  const visible = ['.env.example', '.env.sample', 'package-lock.json', 'pnpm-lock.yaml',
    'yarn.lock', 'resources/book.pdf', '.codex/config.toml', 'answer.js']
  for (const prefix of ['', 'a/b/c/']) {
    const expected = excluded.map(path => prefix + path)
    const paths = [...expected, ...visible.map(path => prefix + path)]
    const ignored = git('-c', 'core.excludesFile=', 'check-ignore', '--no-index', '--', ...paths)
    assert.deepEqual(ignored.trim().split(/\r?\n/), expected)
  }
})
