import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, symlinkSync, statSync, existsSync
} from 'node:fs'
import { stringify, parse } from 'yaml'
import { parseData, readData, serializeData } from '../scripts/lib/contracts.mjs'
import { readCourses } from '../scripts/lib/courses.mjs'
import { readText, writeAtomic, withDashboardLock } from '../scripts/lib/files.mjs'
import { dashboard, validate } from '../scripts/lib/views.mjs'

const cli = fileURLToPath(new URL('../scripts/data.mjs', import.meta.url))
const template = name => readFileSync(new URL('../templates/course/' + name, import.meta.url), 'utf8')

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'playground-data-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const root = join(temp, 'workspace')
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
  const put = (path, value) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof value === 'string' ? value : stringify(value, { aliasDuplicateObjects: false }))
  }
  const get = path => readFileSync(join(root, path), 'utf8')
  put('templates/course/defaults.yaml', template('defaults.yaml'))
  put('README.md', ['متن کاربر', '<!-- catalog:start -->', '<!-- catalog:end -->',
    'پاراگراف دستی', '<!-- progress:start -->', '<!-- progress:end -->', 'پایان'].join('\r\n'))
  function install(slug, overrides = {}) {
    const base = 'courses/' + slug + '/'
    const course = {
      schema_version: 1, id: slug, title: 'درس آزمایشی', category: 'داده', tags: [], status: 'active',
      priority: 1, type: 'concept', goals: ['تمرین'], prerequisites: [], related_courses: [], ...overrides
    }
    const lesson = {
      id: 'a', title: 'اول', prerequisites: [], objectives: ['توضیح'], depth: 'L3', required: true,
      minutes: 25, resources: ['book'], completion: 'حل تمرین', project_checkpoint: null
    }
    const roadmap = {
      schema_version: 1, resources: [{ id: 'book', title: 'کتاب' }],
      modules: [{ id: 'first', title: 'مقدمه', lessons: [lesson, { ...lesson, id: 'b', prerequisites: ['a'] }] }]
    }
    const save = () => {
      put(base + 'course.yaml', course)
      put(base + 'roadmap.yaml', roadmap)
    }
    save()
    put(base + 'README.md', template('README.md').replace('{{title}}', course.title))
    return { course, roadmap, lesson, save, base }
  }
  return { root, run, put, get, install }
}

function progress(status = 'completed') {
  return {
    status, mastery: 'independent', objectives_met: ['توضیح'], evidence: ['answers/result.md'],
    attempts: 1, max_hint: 'H0', last_studied: '2026-12-27T15:00:00+03:30', next_review: '2027-01-03',
    review_reason: null, actual_minutes: null
  }
}

test('empty repository and CLI — read-only comparison and repair', t => {
  const { root, run, get, put } = fixture(t)
  assert.equal(run('dashboard').status, 0)
  assert.equal(run('validate').status, 0)
  assert.deepEqual(readData(root, 'learning/catalog.yaml', 'catalog').courses, [])
  assert.equal(existsSync(join(root, 'courses')), false)
  const before = get('README.md')
  put('README.md', before.replace('هنوز', 'قدیمی'))
  const check = run('validate')
  assert.equal(check.status, 1)
  assert.match(check.stderr, /dashboard/)
  assert.match(get('README.md'), /قدیمی/)
  assert.equal(run('dashboard').status, 0)
  assert.equal(get('README.md'), before)
  assert.equal(run('dashboard', '--unexpected').status, 1)
})

test('same titles, distinct stable IDs, defaults, lesson progress and byte-identical second run', t => {
  const { root, install, put, get, run } = fixture(t)
  const title = 'عنوان | [پیوند](url) <!-- catalog:end -->'
  const { base, roadmap, save } = install('zeta', { title, prerequisites: ['alpha'], language: 'en' })
  install('alpha', { title, related_courses: ['zeta'] })
  roadmap.modules[0].lessons.push({ ...roadmap.modules[0].lessons[0], id: 'c', required: false })
  save()
  put(base + 'answers/result.md', 'پاسخ من')
  put(base + 'context/progress.yaml', {
    schema_version: 1, lessons: { a: progress(), b: progress('skipped'), c: progress() }
  })
  const result = run('dashboard')
  assert.equal(result.status, 0, result.stderr)
  const catalog = parse(get('learning/catalog.yaml'))
  assert.deepEqual(catalog.courses.map(c => [c.id, c.language]), [['alpha', 'fa'], ['zeta', 'en']])
  assert.equal(readCourses(root)[0].course.project.mode, 'learner-driven')
  assert.match(get('README.md'), /^متن کاربر\r\n/)
  assert.match(get('README.md'), /\r\nپاراگراف دستی\r\n/)
  assert.ok(get('README.md').endsWith('پایان'))
  assert.doesNotMatch(get('README.md'), /\[پیوند\]/)
  assert.match(get(base + 'README.md'), /1\/2 \(50٪\)/)
  assert.match(get(base + 'README.md'), /مستقل 3/)
  assert.match(get('courses/alpha/README.md'), /ارزیابی‌نشده 2/)
  assert.match(get(base + 'roadmap.md'), /معیار تکمیل/)
  assert.equal(get(base + 'answers/result.md'), 'پاسخ من')
  const paths = result.stdout.trim().split(/\r?\n/)
  const snapshot = () => paths.map(path => [get(path), statSync(join(root, path)).mtimeMs])
  const before = snapshot()
  assert.deepEqual(dashboard(root), [])
  assert.deepEqual(snapshot(), before)
  validate(root)
})

test('zero mandatory lessons has no percentage', t => {
  const { root, install, get } = fixture(t)
  const { roadmap, save } = install('optional')
  for (const lesson of roadmap.modules[0].lessons) lesson.required = false
  save()
  dashboard(root)
  assert.match(get('README.md'), /تعریف نشده/)
  assert.doesNotMatch(get('README.md'), /NaN|٪/)
})

test('typed YAML writer round-trips shared arrays and refuses invalid data', t => {
  const { root, install } = fixture(t)
  const { roadmap, base } = install('roundtrip')
  const path = base + 'roadmap.yaml'
  writeAtomic(root, path, serializeData('roadmap', roadmap))
  assert.deepEqual(readData(root, path, 'roadmap'), roadmap)
  assert.throws(() => serializeData('roadmap', { ...roadmap, schema_version: 0 }), /نسخه/)
  const entry = progress()
  entry.next_review = '2027-02-29'
  assert.throws(() => serializeData('progress', { schema_version: 1, lessons: { a: entry } }), /next_review/)
})

test('duplicate IDs, broken links and cycles fail before writing any view', t => {
  const { root, install, run, get } = fixture(t)
  const first = install('alpha')
  const second = install('beta')
  dashboard(root)
  const initial = get('learning/catalog.yaml')
  const original = get('courses/alpha/roadmap.md')
  first.lesson.title = 'تغییر'
  first.save()
  const { course, roadmap, save, lesson } = second
  for (const [object, key, value, message] of [
    [course, 'id', 'alpha', /تکراری/],
    [course, 'id', 'other', /پوشه/],
    [course, 'prerequisites', ['absent'], /ارجاع/],
    [course, 'related_courses', ['absent'], /ارجاع/],
    [roadmap, 'modules', [...roadmap.modules, roadmap.modules[0]], /تکراری/],
    [roadmap, 'resources', [...roadmap.resources, roadmap.resources[0]], /تکراری/],
    [roadmap.modules[0].lessons[1], 'id', 'a', /تکراری/],
    [lesson, 'prerequisites', ['missing'], /ارجاع/],
    [lesson, 'prerequisites', ['b'], /چرخه/],
    [lesson, 'resources', ['absent'], /ارجاع/],
    [course, 'schema_version', 0, /نسخه/],
    [course, 'id', 'bad_slug', /نسخه/],
    [course, 'id', 'nul', /نسخه/]
  ]) {
    const old = object[key]
    object[key] = value
    save()
    assert.throws(() => dashboard(root), message)
    assert.throws(() => validate(root), message)
    object[key] = old
  }
  first.course.prerequisites = ['beta']
  course.prerequisites = ['alpha']
  first.save()
  save()
  const result = run('dashboard')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /چرخه/)
  assert.equal(get('learning/catalog.yaml'), initial)
  assert.equal(get('courses/alpha/roadmap.md'), original)
})

test('evidence and resources stay inside their course and point to real files', t => {
  const { root, install, put, run } = fixture(t)
  const { base, roadmap, save } = install('demo')
  const data = { schema_version: 1, lessons: { a: progress() } }
  const context = base + 'context/progress.yaml'
  put(context, data)
  assert.throws(() => validate(root), /پیدا نشد/)
  put(base + 'answers/result.md', 'پاسخ')
  put(context, { ...data, lessons: { missing: progress() } })
  assert.throws(() => validate(root), /ارجاع/)
  put(context, data)
  for (const path of ['../another/file', '..\\..\\README.md', 'D:\\file', '/file', '\\\\server\\file', 'file:stream']) {
    roadmap.resources[0].path = path
    save()
    assert.throws(() => dashboard(root), /مسیر/)
  }
  roadmap.resources[0].path = 'resources/book.md'
  save()
  assert.throws(() => dashboard(root), /پیدا نشد/)
  put(base + 'resources/book.md', 'متن')
  data.lessons.a.evidence = ['../../README.md']
  put(context, data)
  const result = run('validate')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /مسیر/)
  assert.equal(existsSync(join(root, 'learning')), false)
})

test('YAML rejects duplicate keys, aliases, explicit tags and complex or ambiguous mappings', () => {
  for (const source of [
    'schema_version: 1\nschema_version: 1\ncourses: []',
    'schema_version: 1\ncourses: &x [*x]', 'schema_version: !!int 1\ncourses: []',
    'schema_version: 1\ncourses: !custom []', 'schema_version: 1\ncourses: []\n---\n{}',
    'schema_version: 1\ncourses: []\n__proto__: {}', 'schema_version: 1\ncourses: []\n[complex]: value',
    '%YAML 1.1\n---\nschema_version: 1\ncourses: []'
  ]) assert.throws(() => parseData('catalog', source), /YAML/)
  for (const source of ['schema_version: "1"\ncourses: []', 'schema_version: 1\ncourses: []\nextra: 1']) {
    assert.throws(() => parseData('catalog', source), /نسخه/)
  }
})

test('read and write block directory junctions and unsafe names, including missing targets', t => {
  const { root, get } = fixture(t)
  const outside = join(dirname(root), 'outside')
  mkdirSync(outside)
  writeFileSync(join(outside, 'catalog.yaml'), 'دست نزن')
  symlinkSync(outside, join(root, 'learning'), 'junction')
  assert.throws(() => dashboard(root), /پیوند/)
  for (const path of ['learning/catalog.yaml', 'learning/new', '../outside/new', 'C:\\file', 'con.txt', '/file']) {
    assert.throws(() => readText(root, path, true), /پیوند|مسیر/)
    assert.throws(() => writeAtomic(root, path, 'خطا'), /پیوند|مسیر/)
  }
  assert.equal(readFileSync(join(outside, 'catalog.yaml'), 'utf8'), 'دست نزن')
  assert.equal(existsSync(join(outside, 'new')), false)
  assert.equal(get('README.md').includes('هنوز'), false)
})

test('shared lock and malformed readme markers stop all writes and release own lock', t => {
  const { root, install, put, get } = fixture(t)
  install('demo')
  withDashboardLock(root, () => assert.throws(() => dashboard(root), /قفل/))
  const before = get('README.md')
  for (const text of [before.replace('<!-- catalog:start -->', ''), before + '\n<!-- progress:end -->',
    before.replace('<!-- catalog:end -->', '').replace('پایان', '<!-- catalog:end -->')]) {
    put('README.md', text)
    assert.throws(() => dashboard(root), /نشانه/)
    assert.equal(get('README.md'), text)
    assert.equal(existsSync(join(root, 'courses/demo/roadmap.md')), false)
    assert.equal(existsSync(join(root, '.playground/dashboard.lock')), false)
  }
  put('README.md', before)
  dashboard(root)
  validate(root)
})
