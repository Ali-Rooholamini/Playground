import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('doctor checks upstream locally and keeps credentials out of diagnostics', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'doctor-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const path of ['scripts', 'package.json', 'node_modules']) {
    cpSync(path, join(cwd, path), { recursive: true })
  }
  for (const path of ['.agents/skills', '.codex/agents', 'schemas', 'templates', 'learning']) {
    mkdirSync(join(cwd, path), { recursive: true })
  }
  for (const path of ['AGENTS.md', 'learning/catalog.yaml']) writeFileSync(join(cwd, path), '')
  const git = (...args) => execFileSync('git', args, { cwd })
  const doctor = () => spawnSync(process.execPath, ['scripts/doctor.mjs'], {
    cwd, encoding: 'utf8', env: { ...process.env, npm_config_user_agent: 'npm/11' }
  })
  git('init', '-q', '-b', 'main')
  assert.equal(doctor().status, 1)
  git('remote', 'add', 'origin', '../local.git')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'base')
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  git('branch', '--set-upstream-to=origin/main')
  const ready = doctor()
  assert.equal(ready.status, 0, ready.stdout + ready.stderr)
  git('remote', 'set-url', '--push', 'origin', 'https://user:dummy-secret@example.invalid/repo')
  const rejected = doctor()
  assert.equal(rejected.status, 1)
  assert.doesNotMatch(rejected.stdout + rejected.stderr, /dummy-secret/)
})
