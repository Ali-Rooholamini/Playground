import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { stringify, parse } from 'yaml'
import { courseCommand } from '../scripts/lib/creation.mjs'
import { withDashboardLock } from '../scripts/lib/files.mjs'
import { dashboard, validate } from '../scripts/lib/views.mjs'

const repo = resolve(import.meta.dirname, '..')
const cli = join(repo, 'scripts/create-course.mjs')

function workspace(t) {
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

test('CLI installs project and book with identical titles, only first lesson, idempotent approval and replay', t => {
  const { root, get, put, draft, snapshot } = workspace(t)
  for (const [id, type] of [['sort', 'project'], ['read', 'book']]) {
    const item = draft(id, type)
    if (type === 'book') {
      item.plan.course.prerequisites = ['sort']
      item.plan.course.language = 'en'
      item.save()
    }
    const info = item.ok('draft')
    assert.equal(info.status, 'pending')
    assert.equal(info.minutes, 50)
    assert.deepEqual(info.similar, type === 'book' ? ['sort'] : [])
    const { revision } = info
    assert.equal(item.command('create', revision).status, 1)
    assert.equal(existsSync(join(root, 'courses', id)), false)
    assert.equal(item.ok('approve', revision).status, 'approved')
    const approved = snapshot()
    item.ok('approve', revision)
    assert.deepEqual(snapshot(), approved)
    const result = item.ok('create', revision)
    const base = 'courses/' + id + '/'
    assert.equal(result.start, base + 'modules/unit/lessons/one/lesson.md')
    assert.match(get(result.start), /توضیح دلیل/)
    assert.equal(existsSync(join(root, base, 'modules/unit/lessons/two')), false)
    assert.equal(existsSync(join(root, base, 'context')), false)
    assert.equal(parse(get(base + 'course.yaml')).language, type === 'book' ? 'en' : undefined)
    assert.match(get(base + 'README.md'), /ارزیابی‌نشده 2/)
    assert.match(get(base + 'roadmap.md'), /تمرین — /)
    assert.doesNotMatch(get(base + 'AGENTS.md') + get(base + 'README.md') + get(result.start), /{{/)
    put(base + 'modules/unit/lessons/one/notes.md', 'یادداشت خصوصی')
    const before = snapshot()
    assert.equal(item.ok('approve', revision).status, 'unchanged')
    assert.equal(item.ok('create', revision).status, 'unchanged')
    assert.deepEqual(dashboard(root), [])
    assert.deepEqual(dashboard(root), [])
    assert.deepEqual(snapshot(), before)
    validate(root)
  }
  assert.match(get('README.md'), /^یادداشت من/)
  assert.deepEqual(parse(get('learning/catalog.yaml')).courses.map(c => c.type), ['book', 'project'])
})

test('CLI binds approval to reviewed content, revision and slug across rejection, revision and template changes', t => {
  const { root, get, put, draft } = workspace(t)
  const item = draft('demo')
  const { revision, review } = item.ok('draft')
  const original = get(review)
  assert.equal(original, get(item.path))
  assert.equal(item.ok('draft').revision, revision)
  item.ok('reject', revision)
  assert.equal(item.command('approve', revision).status, 1)
  assert.equal(item.command('create', revision).status, 1)
  const second = item.ok('draft').revision
  assert.notEqual(second, revision)
  item.ok('approve', second)
  item.lesson.title = 'اصلاح'
  item.save()
  assert.equal(get(review), original)
  assert.equal(item.command('create', second).status, 1)
  const third = item.ok('draft').revision
  assert.notEqual(third, second)
  assert.equal(item.command('approve', second).status, 1)
  assert.equal(item.command('create', third).status, 1)
  item.ok('approve', third)
  put('templates/lesson.md', get('templates/lesson.md') + '\n')
  assert.throws(() => item.invoke('create', third), /نسخه/)
  assert.equal(existsSync(join(root, 'courses')), false)
  const fourth = item.ok('draft')
  item.invoke('approve', fourth.revision)
  put(fourth.review, 'دستکاری')
  assert.throws(() => item.invoke('create', fourth.revision), /نسخه/)
  const final = item.ok('draft').revision
  item.ok('approve', final)
  assert.match(get(item.ok('create', final).start), /اصلاح/)
  assert.throws(() => draft('other').invoke('approve', final), /نسخه/)
})

test('invalid plans and injected decision fields fail before registration', t => {
  const { root, draft } = workspace(t)
  const { plan, lesson, save, invoke } = draft('demo')
  const { course, roadmap } = plan
  for (const [object, key, value, message] of [
    [plan, 'approved', true, /نسخه/], [course, 'id', 'bad_slug', /نسخه/], [course, 'id', 'other', /شناسه/],
    [course, 'related_courses', ['missing'], /ارجاع/], [course, 'prerequisites', ['demo'], /چرخه/],
    [course, 'status', 'completed', /active/], [course, 'type', 'project', /پروژه/],
    [lesson, 'exercise', undefined, /تمرین/], [lesson, 'prerequisites', ['two'], /چرخه/],
    [lesson, 'resources', ['absent'], /ارجاع/], [lesson, 'id', 'two', /تکراری/],
    [roadmap.resources[0], 'path', '../private', /منبع/]
  ]) {
    const old = object[key]
    object[key] = value
    save()
    assert.throws(() => invoke('draft'), message)
    object[key] = old
  }
  assert.equal(existsSync(join(root, '.playground/drafts/demo/decision.yaml')), false)
  assert.equal(existsSync(join(root, 'courses')), false)
})

test('CLI rejects ambiguous arguments, unsafe paths and junctions', t => {
  const { root, tmp, run, draft } = workspace(t)
  const { path, invoke } = draft('test')
  for (const args of [
    ['create', '--draft', path], ['draft', '--draft', path, '--draft', path],
    ['draft', '--draft', path, '--approve'], ['draft', '--draft', '../plan.yaml'],
    ['draft', '--draft', join(root, path)], ['draft', '--draft', 'learning/catalog.yaml']
  ]) assert.equal(run(...args).status, 1)
  const outside = join(tmp, 'outside')
  mkdirSync(outside)
  symlinkSync(outside, join(root, '.playground/drafts/link'), 'junction')
  assert.match(run('draft', '--draft', '.playground/drafts/link/plan.yaml').stderr, /پیوند/)
  const { revision } = invoke('draft')
  invoke('approve', revision)
  symlinkSync(outside, join(root, 'courses'), 'junction')
  assert.throws(() => invoke('create', revision), /پیوند/)
  assert.deepEqual(readdirSync(outside), [])
})

test('lock, broken template and existing destination leave user files and views untouched', t => {
  const { root, put, get, draft, snapshot } = workspace(t)
  const { invoke } = draft('demo')
  withDashboardLock(root, () => assert.throws(() => invoke('draft'), /قفل/))
  const template = get('templates/lesson.md')
  put('templates/lesson.md', 'ناقص')
  const bad = invoke('draft').revision
  invoke('approve', bad)
  const original = snapshot()
  assert.throws(() => invoke('create', bad), /قالب/)
  assert.deepEqual(snapshot(), original)
  assert.deepEqual(readdirSync(join(root, '.playground')), ['drafts'])
  put('templates/lesson.md', template)
  const { revision } = invoke('draft')
  invoke('approve', revision)
  put('courses/demo/notes.md', 'حفظ شود')
  const before = snapshot()
  assert.throws(() => invoke('create', revision), /مقصد/)
  assert.deepEqual(snapshot(), before)
})

test('installed approval validated independently of local drafts, supported legacy courses need no migration', t => {
  const { root, draft, put, get } = workspace(t)
  const { invoke } = draft('demo')
  const { revision } = invoke('draft')
  invoke('approve', revision)
  invoke('create', revision)
  rmSync(join(root, '.playground'), { recursive: true })
  validate(root)
  const path = 'courses/demo/creation.yaml'
  put(path, stringify({ ...parse(get(path)), status: 'rejected' }))
  assert.throws(() => validate(root), /تأیید/)
  rmSync(join(root, path))
  validate(root)
})
