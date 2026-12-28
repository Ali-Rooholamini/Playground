import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { inspect, readText, sessionWrites, withLock, writeAtomic } from './files.mjs'
import { localDate, reviewQueue } from './assessment.mjs'

export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const logPath = id => '.playground/sync/' + id + '.json'

export function loadLog(root, id) {
  const data = readText(root, logPath(id), true)
  if (data === undefined) return
  const log = JSON.parse(data)
  if (log.session !== id) throw Error('شناسهٔ سابقهٔ محلی ناسازگار است.')
  return log
}

export function saveLog(root, log) {
  writeAtomic(root, logPath(log.session), JSON.stringify(log, null, 2) + '\n')
}

export function fingerprint(root, path) {
  const file = inspect(root, path)
  return file ? digest(readFileSync(file)) : null
}

// Only the checkpoint writer can add paths. A later manual edit must never
// become part of a generated view merely because another checkpoint rewrote it.
export function trackSession(root, input, action) {
  const id = input.session_id
  if (!inspect(root, logPath(id))) return action()
  return withLock(root, 'sync-' + id, () => {
    const log = loadLog(root, id)
    if (log.course !== input.course_id) throw Error('شناسهٔ جلسه متعلق به دورهٔ دیگری است.')
    if (log.closed) return action()
    function observe(path) {
      if (path.startsWith('.playground/')) return
      const prior = fingerprint(root, path)
      if (prior !== (log.files[path] ?? log.initial[path] ?? null) || log.dirty.includes(path)) {
        log.mixed.push(path)
      }
      return text => {
        log.files[path] = digest(text)
      }
    }
    try {
      const result = sessionWrites.run(observe, action)
      if (result.report && log.files[result.report]) log.closed = result.report
      return result
    } finally {
      saveLog(root, log)
    }
  })
}

export function sessionReport(root, record, report, check) {
  const { state, item, latest } = record
  const events = [...record.events.values()].filter(e => e.checkpoint.session_id === state.session_id)
  const path = item.base + '/sessions/' + localDate(state.updated_at) + '-' + state.session_id + '.md'
  const lines = [
    '# جلسهٔ ' + state.session_id, '', '## زمان و فعالیت‌های انجام‌شده', '',
    ...events.map(({ updated_at, checkpoint: c }) =>
      '- ' + updated_at + ' · ' + (c.activity?.kind ?? c.action) + ' · ' + c.result +
      (c.actual_minutes ? ' · ' + c.actual_minutes + ' دقیقه' : '')),
    '', '## شواهد و نتیجه', '', latest.checkpoint.result,
    ...events.map(e => '- context/events/' + e.checkpoint.event_id + '.yaml' + (e.evidence ? ' · ' + e.evidence.path : '')),
    '', '## پرسش و تأیید معلق', '', state.pending_question ?? 'پرسش باز ندارد.',
    'تأیید معلق — ' + (state.awaiting_confirmation ? 'بله' : 'خیر'),
    '', '## نقطهٔ ادامه و اقدام بعدی', '', state.lesson_id + ' · ' + state.stage + ' · ' + report.next_action,
    '', '## مرورهای پیشنهادی', ''
  ]
  const queue = reviewQueue(item, record.progress).slice(0, 3)
  for (const entry of queue) lines.push('- ' + entry.lesson_id + ' · ' + entry.due + ' · ' + entry.reason)
  if (!queue.length) lines.push('مرور زمان‌بندی‌شده‌ای وجود ندارد.')
  const content = lines.join('\n') + '\n'
  const existing = readText(root, path, true)
  if (existing === undefined && !check) writeAtomic(root, path, content)
  else if (existing?.replaceAll('\r\n', '\n') !== content) throw Error('گزارش جلسه را بررسی کنید. ' + path)
  return path
}
