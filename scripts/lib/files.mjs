import {
  lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync
} from 'node:fs'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'

export const sessionWrites = new AsyncLocalStorage()

export function segments(relative) {
  const parts = relative.split(/[\\/]/)
  const reserved = /^(?:aux|con|prn|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i
  if (parts.some(part => !part || /[<>:"|?*\x00-\x1f]|[. ]$/.test(part) || reserved.test(part))) {
    throw Error('مسیر نسبی مستقیم و بدون نام رزرو‌شده، نقطه یا ارجاع به والد لازم است.')
  }
  return parts
}

// root is the trusted workspace. Inspect each component before traversing it.
export function inspect(root, relative, directory = false) {
  const parts = segments(relative)
  let path = root
  for (const [index, part] of parts.entries()) {
    path = join(path, part)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat) return undefined
    if (stat.isSymbolicLink()) throw Error(relative + ' — مسیر پیوندی مجاز نیست.')
    const folder = directory || index < parts.length - 1
    if (folder ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) {
      throw Error(relative + ' — نوع فایل یا پوشه را بررسی کنید.')
    }
  }
  return path
}

export function folders(root, relative) {
  const path = inspect(root, relative, true)
  if (!path) return []
  const names = readdirSync(path).sort()
  for (const name of names) inspect(root, relative + '/' + name, true)
  return names
}

export function requireFile(root, relative) {
  const path = inspect(root, relative)
  if (!path) throw Error(relative + ' — فایل پیدا نشد. ارجاع را بررسی کنید.')
  return path
}

export function readText(root, relative, optional = false) {
  const path = optional ? inspect(root, relative) : requireFile(root, relative)
  if (!path) return undefined
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path))
  } catch {
    throw Error(relative + ' — دسترسی و کدگذاری UTF-8 را بررسی کنید.')
  }
}

function destination(root, relative) {
  inspect(root, relative)
  const path = join(root, ...segments(relative))
  mkdirSync(dirname(path), { recursive: true })
  inspect(root, relative)
  return path
}

export function writeAtomic(root, relative, text) {
  const path = destination(root, relative)
  const recordWrite = sessionWrites.getStore()?.(relative)
  const temp = join(dirname(path), '.' + randomUUID() + '.tmp')
  try {
    writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
    renameSync(temp, path)
    recordWrite?.(text)
  } catch (error) {
    if (error.code !== 'EEXIST' && lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp)
    throw error
  }
}

export function withLock(root, name, action) {
  const path = destination(root, '.playground/' + name + '.lock')
  try {
    writeFileSync(path, String(process.pid), { flag: 'wx' })
  } catch (error) {
    if (error.code === 'EEXIST') throw Error('قفل ' + name + ' فعال است. پس از پایان اجرای قبلی دوباره امتحان کنید.')
    throw error
  }
  try {
    return action()
  } finally {
    unlinkSync(path)
  }
}

export function withDashboardLock(root, action) {
  return withLock(root, 'dashboard', action)
}
