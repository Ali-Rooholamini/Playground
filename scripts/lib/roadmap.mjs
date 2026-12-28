import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { readData, serializeData, validateId } from './contracts.mjs'
import { checkRoadmap, readCourses } from './courses.mjs'
import { requireFile, segments, withDashboardLock, withLock, writeAtomic } from './files.mjs'
import { replay } from './session-log.mjs'
import { teachingViews } from './teaching-views.mjs'
import { writeViews } from './views.mjs'

function positions(roadmap) {
  const entries = new Map()
  for (const module of roadmap.modules) {
    for (const lesson of module.lessons) {
      entries.set(lesson.id, { module: module.id, order: entries.size + 1, lesson })
    }
  }
  return entries
}

function redesign(root, record, draft) {
  const { item, state, project } = record
  const proposed = readData(root, draft, 'roadmap')
  if (record.reading && Object.keys(record.reading).some(id =>
    !isDeepStrictEqual(item.roadmap.resources.find(r => r.id === id), proposed.resources.find(r => r.id === id)))) {
    throw Error('منابع دارای نشانگر مطالعه را با همان شناسه و مشخصات حفظ کنید.')
  }
  const active = checkRoadmap(proposed, draft)
  if (proposed.archive || proposed.revision || [...active.values()].some(l => l.storage_module)) {
    throw Error('فقط modules و resources را همراه schema_version بدهید.')
  }
  const before = positions(item.roadmap)
  const after = positions(proposed)
  const archive = [...item.roadmap.archive ?? []]
  const current = [state?.lesson_id, state?.return_to?.lesson_id].filter(Boolean)
  const diff = []
  for (const [id, old] of before) {
    const next = after.get(id)
    const storage = old.lesson.storage_module ?? old.module
    if (!next) {
      if (current.includes(id)) throw Error('ابتدا از درس جاری و مبدأ بازگشت خارج شوید.')
      archive.push({ ...old.lesson, storage_module: storage })
    } else {
      if (storage !== next.module) next.lesson.storage_module = storage
      // Earlier assessment and study events are replayed against this lesson.
      if (record.progress.lessons[id] &&
          (old.lesson.objectives.some(o => !next.lesson.objectives.includes(o)) ||
           old.lesson.resources.some(r => !next.lesson.resources.includes(r)))) {
        throw Error('هدف‌ها و منابع درس دارای سابقه را حفظ کنید. ' + id)
      }
    }
    if (!isDeepStrictEqual(old, next)) diff.push({ id, before: old, after: next ?? null })
  }
  for (const [id, next] of after) {
    if (!before.has(id)) diff.push({ id, before: null, after: next })
  }
  if (archive.length) proposed.archive = archive
  checkRoadmap(proposed, draft)
  const lessons = [...active.values()]
  if (lessons[0].prerequisites.length || lessons.some(l => !l.exercise) ||
      (item.course.type === 'project' && !lessons.some(l => l.project_checkpoint))) {
    throw Error('آمادگی درس اول، تمرین‌ها و نقطهٔ بررسی پروژه را کنترل کنید.')
  }
  for (const resource of proposed.resources) {
    if (resource.path) requireFile(root, item.base + '/' + segments(resource.path).join('/'))
  }
  if (project && active.get(state.lesson_id).project_checkpoint !==
      before.get(state.lesson_id).lesson.project_checkpoint) throw Error('ابتدا مرحلهٔ باز پروژه را ببندید.')
  const context = {
    current, exercise: state?.exercise_id ?? null, project: project?.id ?? null,
    events: record.events.size, archived: archive.map(l => l.id)
  }
  const candidate = { ...item, lessons, roadmap: proposed, history: [...lessons, ...archive] }
  const replayed = replay(root, item.course.id, candidate)
  teachingViews(root, replayed, 'preview')
  return {
    path: item.base + '/roadmap.yaml', data: proposed, schema: 'roadmap',
    impact: { ...context, diff, before: item.roadmap, after: proposed }
  }
}

export function changeCourse(root, id, revision, status) {
  validateId(id)
  return withDashboardLock(root, () => withLock(root, 'course-' + id, () => {
    const record = replay(root, id)
    const { course, base } = record.item
    const draft = '.playground/drafts/' + id + '/roadmap.yaml'
    const plan = status === undefined ? redesign(root, record, draft) : {
      path: base + '/course.yaml', data: { ...course, status }, schema: 'course',
      impact: { before: course.status, after: status, events: record.events.size }
    }
    const { path, data, schema, impact } = plan
    serializeData(schema, data)
    const fingerprint = createHash('sha256').update(JSON.stringify([id, course, impact])).digest('hex')
    if (revision === undefined) return { revision: fingerprint, impact }
    if (revision !== fingerprint) throw Error('نسخه تغییر کرده است. پیش‌نمایش و تأیید تازه لازم است.')
    if (schema === 'roadmap') data.revision = revision
    readCourses(root)
    writeAtomic(root, path, serializeData(schema, data))
    try {
      teachingViews(root, replay(root, id), 'write')
      writeViews(root)
    } catch (error) {
      throw Error('تغییر ثبت شد. پس از رفع خطا resume و dashboard را اجرا کنید. ' + error.message)
    }
    return { revision, path }
  }))
}
