import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import { isAlias, isScalar, parseDocument, stringify, visit } from 'yaml'
import { readText } from './files.mjs'
import { resolve } from 'node:path'

const ajv = new Ajv({ strict: true, ownProperties: true })
addFormats(ajv)
const root = resolve(import.meta.dirname, '../..')
for (const name of ['common', 'defaults', 'course', 'roadmap', 'progress', 'catalog', 'plan', 'decision',
  'checkpoint', 'event', 'state', 'last-session', 'activity', 'reading-progress', 'assessment', 'review-queue',
  'memory']) {
  ajv.addSchema(JSON.parse(readText(root, 'schemas/' + name + '.v1.json')))
}

export function validateId(id) {
  if (!ajv.getSchema('common.v1.json#/definitions/id')(id)) throw Error('شناسهٔ دوره نامعتبر است.')
}

export function validateData(name, data, path = name) {
  const check = ajv.getSchema(name + '.v1.json') ?? ajv.getSchema('memory.v1.json#/definitions/' + name)
  if (!check(data)) {
    const error = check.errors[0]
    throw Error(path + ' — قرارداد نسخهٔ ۱ را بررسی کنید. ' + error.instancePath + ' ' + error.message)
  }
  return data
}

export function parseData(name, source, path = name) {
  let data
  try {
    const doc = parseDocument(source, { schema: 'core', prettyErrors: false, resolveKnownTags: false })
    if (doc.errors.length || doc.warnings.length || doc.directives.yaml.version !== '1.2') throw Error()
    visit(doc, {
      Node(_, node) {
        if (isAlias(node) || node.tag || node.anchor ||
            (isScalar(node) && typeof node.value === 'number' && !Number.isFinite(node.value))) throw Error()
      },
      Pair(_, pair) {
        if (!isScalar(pair.key) || typeof pair.key.value !== 'string' ||
            ['__proto__', 'prototype', 'constructor', '<<'].includes(pair.key.value)) throw Error()
      }
    })
    data = doc.toJS({ maxAliasCount: 0 })
  } catch {
    throw Error(path + ' — یک سند سادهٔ YAML 1.2 با کلیدهای متنی یکتا و بدون برچسب یا پیوند بدهید.')
  }
  return validateData(name, data, path)
}

export function readData(root, path, name, optional = false) {
  const text = readText(root, path, optional)
  if (text !== undefined) return parseData(name, text, path)
}

export function serializeData(name, data) {
  validateData(name, data)
  return stringify(data, { aliasDuplicateObjects: false, lineWidth: 0 })
}
