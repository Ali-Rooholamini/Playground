import { readdirSync } from 'node:fs'
import { parseData, readData, serializeData } from './contracts.mjs'
import { checkProgress, readStructure } from './courses.mjs'
import { folders, inspect, readText, writeAtomic, withLock } from './files.mjs'
import { applyEvent } from './session-state.mjs'

const lastFile = 'learning/last-session.yaml'

function eventNames(root, base) {
  const path = inspect(root, base + '/context/events', true)
  if (!path) return []
  const names = readdirSync(path).filter(name => !/^\.[a-f0-9-]{36}\.tmp$/.test(name))
  for (const name of names) {
    if (!name.endsWith('.yaml')) throw Error('نام فایل رویداد را بررسی کنید. ' + name)
  }
  return names
}

function readEvent(root, base, name) {
  const event = readData(root, base + '/context/events/' + name, 'event')
  if (name !== event.checkpoint.event_id + '.yaml' || base !== 'courses/' + event.checkpoint.course_id) {
    throw Error('نام یا محل فایل با شناسهٔ رویداد سازگار نیست. ' + name)
  }
  return event
}

export function replay(root, id, candidate) {
  const base = 'courses/' + id
  const course = readData(root, base + '/course.yaml', 'course')
  if (course.id !== id) throw Error('نام پوشه و شناسهٔ دوره باید یکسان باشند.')
  const item = candidate ?? readStructure(root, course)
  const record = { item, events: new Map() }
  const names = eventNames(root, base)
  if (!names.length) {
    if (inspect(root, base + '/context/state.yaml') || inspect(root, base + '/context/current.md')) {
      throw Error('رویدادهای این وضعیت پیدا نشدند. قبل از شروع تاریخچه را بازیابی کنید.')
    }
    record.progress = readData(root, base + '/context/progress.yaml', 'progress', true) ??
      { schema_version: 1, lessons: {} }
    checkProgress(root, item, record.progress.lessons)
    return record
  }
  const events = names.map(name => readEvent(root, base, name))
  events.sort((a, b) => a.checkpoint.expected_revision - b.checkpoint.expected_revision)
  for (const event of events) applyEvent(record, event)
  checkProgress(root, item, events[0].initial_progress.lessons)
  return record
}

// Look at one event per course when the revision matches. A missing/stale state
// after a crash requires a full replay only for that course.
function latestEvent(root, id) {
  const base = 'courses/' + id
  const names = eventNames(root, base)
  if (!names.length) return
  const raw = readText(root, base + '/context/state.yaml', true)
  let state
  if (raw !== undefined) {
    try {
      state = parseData('state', raw)
    } catch {
      return replay(root, id).latest
    }
  }
  if (state?.revision === names.length && names.includes(state.event_id + '.yaml')) {
    const event = readEvent(root, base, state.event_id + '.yaml')
    if (event.checkpoint.expected_revision + 1 === names.length) return event
  }
  return replay(root, id).latest
}

export function lastActivity(root) {
  let latest
  for (const id of folders(root, 'courses')) {
    const event = latestEvent(root, id)
    if (!event || (latest && Date.parse(event.updated_at) < Date.parse(latest.updated_at))) continue
    const { course_id, event_id, session_id, expected_revision } = event.checkpoint
    latest = {
      schema_version: 1, course_id, event_id, session_id,
      revision: expected_revision + 1, updated_at: event.updated_at
    }
  }
  return latest
}

export function syncView(root, path, expected, check) {
  const actual = readText(root, path, true)
  if (actual?.replaceAll('\r\n', '\n') === expected?.replaceAll('\r\n', '\n')) return
  if (check || expected === undefined) {
    throw Error(path + ' — نمای جلسه ناسازگار است. رویدادها را بررسی و npm run resume را اجرا کنید.')
  }
  writeAtomic(root, path, expected)
}

export function syncLast(root, check = false) {
  const sync = () => {
    const activity = lastActivity(root)
    syncView(root, lastFile, activity && serializeData('last-session', activity), check)
  }
  if (check) sync()
  else withLock(root, 'last-session', sync)
}
