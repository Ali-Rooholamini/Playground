import { folders, requireFile, segments } from './files.mjs'
import { readData } from './contracts.mjs'

function indexById(items, file) {
  const index = new Map()
  for (const item of items) {
    if (index.has(item.id)) throw Error(file + ' — شناسهٔ تکراری ' + item.id)
    index.set(item.id, item)
  }
  return index
}

function referenced(index, id, file) {
  if (!index.has(id)) throw Error(file + ' — ارجاع نامعتبر به ' + id)
  return index.get(id)
}

function checkPrerequisites(index, file) {
  const visiting = new Set()
  const done = new Set()
  function visit(item) {
    if (done.has(item)) return
    if (visiting.has(item)) throw Error(file + ' — چرخهٔ پیش‌نیاز در ' + item.id)
    visiting.add(item)
    for (const id of item.prerequisites) visit(referenced(index, id, file))
    visiting.delete(item)
    done.add(item)
  }
  for (const item of index.values()) visit(item)
}

function checkFile(root, base, path) {
  // Validate before combining so an absolute Windows or POSIX path cannot become relative.
  requireFile(root, base + '/' + segments(path).join('/'))
}

export function checkRoadmap(roadmap, path) {
  indexById(roadmap.modules, path)
  const lessons = roadmap.modules.flatMap(module => module.lessons)
  checkPrerequisites(indexById(lessons, path), path)
  const byId = indexById([...lessons, ...roadmap.archive ?? []], path)
  checkPrerequisites(byId, path)
  const resources = indexById(roadmap.resources, path)
  for (const lesson of byId.values()) {
    for (const id of lesson.resources) referenced(resources, id, path)
  }
  return byId
}

export function readStructure(root, course, base = 'courses/' + course.id) {
  const creation = readData(root, base + '/creation.yaml', 'decision', true)
  if (creation && (creation.id !== course.id || creation.status !== 'approved')) {
    throw Error(base + ' — تأیید نصب این دوره معتبر نیست.')
  }
  const path = base + '/roadmap.yaml'
  const roadmap = readData(root, path, 'roadmap')
  const byId = checkRoadmap(roadmap, path)
  for (const resource of roadmap.resources) {
    if (resource.path) checkFile(root, base, resource.path)
  }

  const lessons = roadmap.modules.flatMap(module => module.lessons)
  return { base, course, roadmap, lessons, history: [...byId.values()] }
}

export function checkProgress(root, structure, progress) {
  const { base } = structure
  const byId = indexById(structure.history, base)
  const context = base + '/context/progress.yaml'
  for (const [id, entry] of Object.entries(progress)) {
    const lesson = referenced(byId, id, context)
    for (const objective of entry.objectives_met) {
      if (!lesson.objectives.includes(objective)) throw Error(context + ' — هدف ناشناخته در درس ' + id)
    }
    for (const file of entry.evidence) checkFile(root, base, file)
  }
}

export function readCourse(root, course, base = 'courses/' + course.id) {
  const structure = readStructure(root, course, base)
  const progress = readData(root, base + '/context/progress.yaml', 'progress', true)?.lessons ?? {}
  checkProgress(root, structure, progress)
  return { ...structure, progress }
}

export function checkCourseLinks(courses) {
  const byId = indexById(courses, 'courses')
  for (const course of courses) {
    const path = 'courses/' + course.id + '/course.yaml'
    for (const related of course.related_courses) {
      if (related === course.id) throw Error(path + ' — ارجاع دوره به خودش مجاز نیست.')
      referenced(byId, related, path)
    }
  }
  checkPrerequisites(byId, 'courses')
}

export function readCourses(root) {
  const defaults = readData(root, 'templates/course/defaults.yaml', 'defaults')
  const slugs = folders(root, 'courses')
  const courses = slugs.map(slug => ({
    ...defaults, ...readData(root, 'courses/' + slug + '/course.yaml', 'course')
  }))
  checkCourseLinks(courses)
  for (const [i, course] of courses.entries()) {
    if (slugs[i] !== course.id) throw Error('courses/' + slugs[i] + '/course.yaml — نام پوشه باید همان شناسهٔ دوره باشد.')
  }
  return courses.map(course => readCourse(root, course))
}
