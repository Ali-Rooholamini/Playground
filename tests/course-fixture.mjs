import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import { checkpoint, resume } from '../scripts/lib/session.mjs'
import { courseCommand } from '../scripts/lib/creation.mjs'
import { dashboard } from '../scripts/lib/views.mjs'

const repo = resolve(import.meta.dirname, '..')
const cli = join(repo, 'scripts/create-course.mjs')

export function workspace(t) {
  const tmp = mkdtempSync(join(tmpdir(), 'playground-create-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const root = join(tmp, 'workspace')
  const get = path => readFileSync(join(root, path), 'utf8')
  const put = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  cpSync(join(repo, 'templates'), join(root, 'templates'), { recursive: true })
  put('README.md', ['یادداشت من', '<!-- catalog:start -->', '<!-- catalog:end -->',
    '<!-- progress:start -->', '<!-- progress:end -->'].join('\n'))
  dashboard(root)
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
  const snapshot = () => readdirSync(root, { recursive: true }).sort()
    .filter(path => statSync(join(root, path)).isFile())
    .map(path => [path, get(path), statSync(join(root, path)).mtimeMs])
  function draft(id, type = 'book') {
    const path = '.playground/drafts/' + id + '/plan.yaml'
    const lesson = {
      id: 'one', title: 'اول', prerequisites: [], objectives: ['توضیح دلیل'], depth: 'L3',
      minutes: 25, required: true, resources: ['source'], completion: 'دفاع از پاسخ',
      exercise: type === 'book' ? 'نقد یک بند' : 'نوشتن تابع مرتب‌سازی',
      project_checkpoint: type === 'project' ? 'اجرای تست تابع' : null
    }
    const plan = {
      schema_version: 1, scope: 'دامنهٔ آزمایشی', initial_level: 'نامعلوم', time_budget: 'هفته‌ای یک ساعت', constraints: [],
      course: {
        schema_version: 1, id, type, title: 'عنوان مشترک', tags: [], status: 'active', priority: 1,
        goals: ['تصمیم مستدل'], category: 'آزمایشی', language: 'fa', prerequisites: [], related_courses: []
      },
      roadmap: {
        schema_version: 1, resources: [{ id: 'source', title: 'منبع' }],
        modules: [{ id: 'unit', title: 'بخش', lessons: [lesson, { ...lesson, id: 'two', required: false, prerequisites: ['one'] }] }]
      }
    }
    const save = () => put(path, stringify(plan, { aliasDuplicateObjects: false }))
    save()
    const invoke = (action, revision) => courseCommand(root, action, { draft: path, revision })
    const command = (action, revision) => run(action, '--draft', path, ...(revision ? ['--revision', revision] : []))
    const ok = (action, revision) => {
      const result = command(action, revision)
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout)
    }
    return { plan, lesson, path, save, command, invoke, ok }
  }
  return { root, tmp, get, put, run, draft, snapshot }
}

export function learningFixture(t, type = 'project', subprocess = false) {
  const cli = join(repo, 'scripts/session.mjs')
  const base = 'courses/learn/'
  const temp = workspace(t)
  const { root, draft, put, get } = temp
  const { invoke } = draft('learn', type)
  const plan = invoke('draft')
  invoke('approve', plan.revision)
  invoke('create', plan.revision)
  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
    if (result.status !== 0) throw Error(result.stderr)
    return JSON.parse(result.stdout)
  }
  let revision = 0
  let session = 'today'
  const read = () => subprocess ? run('resume') : resume(root)
  function submit(input) {
    if (!subprocess) return checkpoint(root, input)
    const file = '.playground/checkpoints/' + input.event_id + '.yaml'
    put(file, stringify(input))
    return run('checkpoint', '--input', file)
  }
  function send(action, options = {}) {
    const input = {
      schema_version: 1, course_id: 'learn', event_id: 'step-' + (revision + 1), session_id: session,
      expected_revision: revision, action, result: 'نتیجهٔ محلی', ...options
    }
    const result = submit(input)
    revision = result.revision
    session = input.session_id
    return input
  }
  const act = activity => send('checkpoint', { activity })
  const progress = () => parse(get(base + 'context/progress.yaml')).lessons.one
  send('start', { change: { lesson_id: 'one' } })
  return { ...temp, read, submit, send, act, progress }
}
