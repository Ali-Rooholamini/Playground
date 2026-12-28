import { parseData, readData, serializeData } from './contracts.mjs'
import { readText, writeAtomic, withLock } from './files.mjs'
import { replay } from './session-log.mjs'

const inbox = 'learning/memory-inbox.md'
const start = '<!-- memory:start -->'
const end = '<!-- memory:end -->'

function section(root, path) {
  const original = readText(root, path, true) ?? ''
  const first = original.indexOf(start)
  const last = original.indexOf(end)
  if (first === -1 && last === -1) return { prefix: original + (original ? '\n\n' : ''), suffix: '\n' }
  if (first < 0 || last < first || original.lastIndexOf(start) !== first || original.lastIndexOf(end) !== last) {
    throw Error('نشانه‌های حافظه را بررسی کنید. ' + path)
  }
  return {
    prefix: original.slice(0, first), suffix: original.slice(last + end.length),
    body: original.slice(first + start.length, last).trim()
  }
}

function render({ prefix, suffix }, body) {
  if (body.includes(start) || body.includes(end)) throw Error('نشانهٔ رزروشده در پیشنهاد است.')
  return prefix + start + '\n' + body + '\n' + end + suffix
}

function load(root) {
  const block = section(root, inbox)
  if (block.body === undefined) return { block, data: { schema_version: 1, items: [] } }
  const match = /^```yaml\r?\n([\s\S]*)\r?\n```$/.exec(block.body)
  if (!match) throw Error('بلوک YAML صندوق حافظه را بررسی کنید.')
  const data = parseData('memory', match[1], inbox)
  const ids = new Set()
  for (const item of data.items) {
    if (ids.has(item.id) || (item.correction && item.status !== 'accepted')) throw Error('تصمیم حافظه ناسازگار است.')
    ids.add(item.id)
  }
  return { block, data }
}

function destinations(root, items) {
  const output = []
  for (const scope of ['preferences', 'goals', 'profile']) {
    const path = 'learning/' + scope + '.md'
    const accepted = items.filter(item => item.scope === scope && item.status === 'accepted')
    const block = section(root, path)
    if (!accepted.length && block.body === undefined) continue
    const lines = accepted.map(item => '- ' + item.id + ' — ' +
      (item.correction ?? item.text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('[', '&#91;'))
    output.push([path, render(block, lines.join('\n'))])
  }
  return output
}

export function validateMemory(root) {
  const { data } = load(root)
  for (const item of data.items) {
    for (const source of item.evidence) checkSource(root, source)
  }
  for (const [path, content] of destinations(root, data.items)) {
    if (readText(root, path, true)?.replaceAll('\r\n', '\n') !== content.replaceAll('\r\n', '\n')) {
      throw Error('نمای حافظه را با memory rebuild بازیابی کنید. ' + path)
    }
  }
}

function checkSource(root, { course_id, event_id }) {
  if (!replay(root, course_id).events.has(event_id)) throw Error('شاهد پیشنهاد را بررسی کنید.')
}

function propose(root, items, input) {
  const { text, scope, evidence, id } = input
  checkSource(root, evidence)
  const normalized = value => value.normalize().trim().replace(/\s+/gu, ' ')
  const same = items.findLast(entry => entry.scope === scope && normalized(entry.text) === normalized(text))
  const existing = items.find(item => item.id === id)
  if (existing && existing !== same) throw Error('شناسهٔ پیشنهاد قبلاً استفاده شده است.')
  if (same) {
    const known = same.evidence.some(e => e.course_id === evidence.course_id && e.event_id === evidence.event_id)
    if (known || same.status === 'accepted') return same
    if (same.status === 'pending') {
      same.evidence.push(evidence)
      return same
    }
    if (existing) throw Error('برای پیشنهاد مجدد شناسهٔ تازه بدهید.')
  }
  const item = { id, scope, text, evidence: [...same?.evidence ?? [], evidence], status: 'pending' }
  items.push(item)
  return item
}

function decide(items, input) {
  const item = items.find(entry => entry.id === input.id)
  if (!item || (item.status !== 'pending' && (item.status !== input.status || item.correction !== input.correction)) ||
      (input.status === 'rejected' && input.correction)) throw Error('شناسه و تصمیم پیشنهاد را بررسی کنید.')
  item.status = input.status
  if (input.correction) item.correction = input.correction
  return item
}

export function memory(root, action, path) {
  if (!['list', 'propose', 'decide', 'rebuild'].includes(action)) throw Error('فرمان حافظه نامعتبر است.')
  if (action === 'list') return load(root).data.items
  return withLock(root, 'memory', () => {
    const { block, data } = load(root)
    const { items } = data
    if (action === 'rebuild' && block.body === undefined) throw Error('ابتدا صندوق حافظه را بازیابی کنید.')
    let item
    if (action !== 'rebuild') {
      if (!/^\.playground\/memory\/[a-z0-9-]+\.yaml$/.test(path ?? '')) throw Error('مسیر .playground/memory/<id>.yaml لازم است.')
      const input = readData(root, path, action === 'propose' ? 'proposal' : 'memory-decision')
      item = action === 'propose' ? propose(root, items, input) : decide(items, input)
    }
    const views = destinations(root, items)
    if (item) {
      const yaml = serializeData('memory', data)
      if (yaml.includes('```')) throw Error('نشانهٔ رزروشده در پیشنهاد است.')
      const expected = render(block, '```yaml\n' + yaml + '```')
      if (readText(root, inbox, true) !== expected) writeAtomic(root, inbox, expected)
    }
    if (action === 'rebuild' || item.status === 'accepted') {
      for (const [file, text] of views) {
        if (readText(root, file, true) !== text) writeAtomic(root, file, text)
      }
    }
    return item ?? { files: views.map(([file]) => file) }
  })
}
