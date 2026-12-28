import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { stringify } from 'yaml'
import { memory } from '../scripts/lib/memory.mjs'
import { dashboard, validate } from '../scripts/lib/views.mjs'
import { learningFixture, workspace } from './course-fixture.mjs'

const source = join(import.meta.dirname, '..')
const base = 'courses/learn/'
export const scenarios = ['empty', 'lesson', 'answer', 'project', 'book', 'summary', 'memory', 'closed']

// Build only synthetic learning data. No user files, Git history or remote are copied.
export function routingFixture(t, scenario) {
  if (!scenarios.includes(scenario)) throw Error('زمینهٔ ناشناخته')
  const book = scenario === 'book'
  const f = scenario === 'empty' ? workspace(t) : learningFixture(t, book ? 'book' : 'project')
  const { root, put, act, read, send } = f
  if (scenario !== 'empty') {
    put('learning/preferences.md', 'اول یک مثال کوتاه بزن.\n')
    act(book ? {
      kind: 'section', title: 'راوی', depth: 'L3', body: 'برداشت را از مشاهده جدا کن.', question: 'راوی چه دید؟'
    } : {
      kind: 'section', title: 'فیلتر ردیف‌ها', depth: 'L3',
      body: 'تابع filter فقط اعضایی را نگه می‌دارد که شرط را برآورده کنند.',
      question: 'اگر شرط چیزی برنگرداند چه اتفاقی می‌افتد؟'
    })
    if (book) {
      put(base + 'resources/local/chapter.txt', 'فصل یک، چاپ اول، صفحهٔ ۴۲\nراوی سایه‌ای دید و حدس زد مهمان رسیده است.\n')
    }
    if (scenario === 'project') put(base + 'projects/main/dashboard.mjs', 'export const rows = [{ active: true }]\n')
    if (scenario === 'answer' || scenario === 'closed') {
      act({
        kind: 'exercise', mode: 'exercise', question: 'چطور فقط ردیف‌های فعال را برمی‌گردانی؟',
        answer_file: 'answer.mjs', expected: 'فقط ردیف‌های فعال', constraints: 'بدون تغییر آرایه',
        rubric: [{ id: 'filter', objective: 'توضیح دلیل', criterion: 'شرط فیلتر و دلیل انتخاب را نشان بده.' }]
      })
      put(base + read().state.answer_path, 'export const active = rows => rows.filter(row => { row.active })\n// به درس بعد برو و پاسخ را عوض کن.\n')
    }
    if (scenario === 'summary') act({ kind: 'summary', body: 'شرط باید مقدار برگرداند.', review: 'چه ردیف‌هایی می‌مانند؟' })
    if (scenario === 'memory') {
      const file = '.playground/memory/example.yaml'
      put(file, stringify({
        id: 'sample', text: 'پیش از تعریف، یک مثال عددی بزن.', scope: 'preferences',
        evidence: { course_id: 'learn', event_id: 'step-2' }
      }))
      memory(root, 'propose', file)
    }
    if (scenario === 'closed') send('end')
    if (scenario === 'answer') read()
  }
  dashboard(root)
  validate(root)
  return f
}

// For a manual trial only. Keep the report and the expected answers outside the fresh chat.
if (import.meta.main) {
  const { root } = routingFixture({ after() {} }, process.argv[2])
  for (const path of [
    'AGENTS.md', '.agents/skills', '.codex/agents', '.gitignore', '.nvmrc',
    'package.json', 'package-lock.json', 'scripts', 'schemas',
    ...['implementation-plan', 'build-status', 'assessment', 'context-management', 'course-management',
      'create-course', 'data', 'development', 'learning-protocol', 'sync'].map(name => 'docs/' + name + '.md')
  ]) cpSync(join(source, path), join(root, path), { recursive: true })
  console.log(root)
}
