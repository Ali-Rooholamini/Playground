import { parseData, serializeData } from './contracts.mjs'
import { readCourses } from './courses.mjs'
import { readText, writeAtomic, withDashboardLock } from './files.mjs'
import { validateSessions } from './session.mjs'
import { validateMemory } from './memory.mjs'

// Escape punctuation in data before placing it in Markdown links and table cells.
export function label(text) {
  return text.replace(/[!-/:-@[-\x60{-~]/g, char => '&#' + char.charCodeAt(0) + ';')
}

function sections(path, source, replacements) {
  const lines = source.split(/(?<=\n)/)
  const output = []
  let from = 0
  for (const [name, content] of Object.entries(replacements)) {
    const marker = side => {
      const expected = '<!-- ' + name + ':' + side + ' -->'
      const indexes = lines.flatMap((line, i) => line.replace(/\r?\n$/, '') === expected ? [i] : [])
      if (indexes.length !== 1) throw Error(path + ' — نشانهٔ یکتای ' + expected + ' لازم است.')
      return indexes[0]
    }
    const start = marker('start')
    const end = marker('end')
    if (start < from || start >= end) throw Error(path + ' — ترتیب نشانه‌های ' + name + ' را بررسی کنید.')
    const newline = lines[start].endsWith('\r\n') ? '\r\n' : '\n'
    output.push(lines.slice(from, start + 1).join(''), content.join(newline), newline)
    from = end
  }
  return output.join('') + lines.slice(from).join('')
}

const levels = {
  unknown: 'ارزیابی‌نشده', introduced: 'آشنا', assisted: 'با کمک',
  independent: 'مستقل', proficient: 'مسلط', mastered: 'تسلط پایدار'
}

function summary({ lessons, progress }) {
  const required = lessons.filter(lesson => lesson.required)
  const done = required.filter(({ id }) => progress[id]?.status === 'completed').length
  const ratio = required.length ? done + '/' + required.length + ' (' + Math.round(100 * done / required.length) + '٪)' : 'تعریف نشده'
  const counts = Object.keys(levels).map(level => {
    const count = lessons.filter(({ id }) => (progress[id]?.mastery ?? 'unknown') === level).length
    return levels[level] + ' ' + count
  })
  return [ratio, counts.join('، ')]
}

function roadmapView({ course, roadmap }) {
  const lines = ['# نقشهٔ راه ' + label(course.title), '']
  for (const module of roadmap.modules) {
    lines.push('## ' + label(module.title) + ' (' + module.id + ')', '')
    for (const lesson of module.lessons) {
      lines.push('### ' + label(lesson.title) + ' (' + lesson.id + ')', '',
        '- ' + (lesson.required ? 'الزامی' : 'اختیاری') + ' · ' + lesson.depth + ' · ' + lesson.minutes + ' دقیقه',
        '- اهداف — ' + lesson.objectives.map(label).join('، '),
        '- پیش‌نیاز — ' + (lesson.prerequisites.join('، ') || 'ندارد'),
        '- منابع — ' + (lesson.resources.join('، ') || 'ندارد'),
        '- معیار تکمیل — ' + label(lesson.completion))
      if (lesson.exercise) lines.push('- تمرین — ' + label(lesson.exercise))
      if (lesson.project_checkpoint) lines.push('- نقطهٔ بررسی پروژه — ' + label(lesson.project_checkpoint))
      lines.push('')
    }
  }
  if (roadmap.archive?.length) {
    lines.push('## بایگانی', '')
    for (const lesson of roadmap.archive) lines.push('- ' + lesson.id + ' — ' + label(lesson.title))
    lines.push('')
  }
  if (roadmap.resources.length) {
    lines.push('## منابع', '')
    for (const resource of roadmap.resources) lines.push('- ' + resource.id + ' — ' + label(resource.title))
    lines.push('')
  }
  return lines.join('\n')
}

export function courseViews(item, readme) {
  const [ratio, distribution] = summary(item)
  return {
    readme: sections(item.base + '/README.md', readme, { progress: [ratio, '', distribution] }),
    roadmap: roadmapView(item), ratio, distribution
  }
}

function plan(root, check) {
  const courses = readCourses(root)
  if (check) validateSessions(root, courses)
  const changes = []
  function compare(path, expected, actual = readText(root, path, true)) {
    if (actual?.replaceAll('\r\n', '\n') !== expected.replaceAll('\r\n', '\n')) {
      changes.push({ path, expected, actual })
    }
  }
  function readme(path, replacements) {
    const actual = readText(root, path)
    compare(path, sections(path, actual, replacements), actual)
  }

  const catalog = []
  const rows = ['| دوره | پیشرفت | تسلط |', '|---|---|---|']
  const entries = []
  for (const item of courses) {
    const { course, base } = item
    const { id, title, category, tags, type, status, priority, language } = course
    entries.push({ id, title, category, tags, type, status, priority, language })
    const link = '[' + label(title) + '](' + base + '/README.md)'
    catalog.push('- ' + link)
    const path = base + '/README.md'
    const source = readText(root, path)
    const views = courseViews(item, source)
    const { ratio, distribution } = views
    rows.push('| ' + link + ' | ' + ratio + ' | ' + distribution + ' |')
    compare(path, views.readme, source)
    compare(base + '/roadmap.md', views.roadmap)
  }
  const path = 'learning/catalog.yaml'
  const actual = readText(root, path, true)
  if (check && actual !== undefined) parseData('catalog', actual, path)
  compare(path, serializeData('catalog', { schema_version: 1, courses: entries }), actual)
  readme('README.md', { catalog: catalog.length ? catalog : ['هنوز دوره‌ای ثبت نشده است.'], progress: rows })
  return changes
}

export function validate(root) {
  validateMemory(root)
  const changes = plan(root, true)
  if (changes.length) {
    throw Error('نماهای ناسازگار را با npm run dashboard بازسازی کنید. ' + changes.map(c => c.path).join('، '))
  }
}

// Both installation and ordinary dashboard updates hold the shared lock.
export function writeViews(root, courseId) {
  const changes = plan(root, false)
  if (courseId) {
    const other = changes.find(({ path }) => path !== 'README.md' && !path.startsWith('courses/' + courseId + '/'))
    if (other) throw Error('ابتدا نمای خارج از جلسه را بررسی کنید. ' + other.path)
  }
  for (const { path, expected, actual } of changes) {
    if (readText(root, path, true) !== actual) throw Error(path + ' — فایل تغییر کرده است. دوباره اجرا کنید.')
    writeAtomic(root, path, expected)
  }
  return changes.map(c => c.path)
}

export function dashboard(root, courseId) {
  return withDashboardLock(root, () => writeViews(root, courseId))
}
