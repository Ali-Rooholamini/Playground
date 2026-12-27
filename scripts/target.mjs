import { lstatSync } from 'node:fs'
import { join } from 'node:path'

const shared = ['scripts', 'tests', 'templates', 'schemas', 'docs', '.agents', '.codex']
const rootFiles = ['AGENTS.md', 'README.md', 'package.json', 'package-lock.json', '.gitignore', '.nvmrc']

function classify(args) {
  if (args.length !== 1) throw Error('یک مسیر بدهید. برای نمونه npm run target -- scripts/target.mjs را اجرا کنید.')
  const parts = args[0].split(/[\\/]/)
  if (parts.some(part => !part || /[<>:"|?*\x00-\x1f]|[. ]$/.test(part))) {
    throw Error('مسیر را از ریشهٔ مخزن، بدون بخش خالی، نقطه یا ارجاع به والد وارد کنید.')
  }

  const [base] = parts
  let scope
  if (parts.length === 1 ? rootFiles.includes(base) : shared.includes(base)) {
    scope = 'development'
  } else if ((base === 'courses' && parts.length >= 3) || (base === 'learning' && parts.length >= 2)) {
    scope = 'learning'
  } else {
    throw Error('مقصد روشن نیست. مسیر کامل فایل مشترک یا فایل آموزشی را مشخص کنید.')
  }

  // A proposed file can be missing. Check every existing parent without following links.
  let path = join(import.meta.dirname, '..')
  for (const [index, part] of parts.entries()) {
    path = join(path, part)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat) break
    if (stat.isSymbolicLink()) throw Error('به جای پیوند، مسیر مستقیم فایل را بدهید.')
    if (index < parts.length - 1 && !stat.isDirectory()) throw Error('بخش میانی مسیر باید پوشه باشد.')
    if (index === parts.length - 1 && !stat.isFile()) throw Error('مسیر یک فایل عادی را بدهید.')
  }
  return scope
}

try {
  console.log(classify(process.argv.slice(2)))
} catch (error) {
  console.error(error.code ? 'خواندن مسیر ممکن نیست. دسترسی و نام فایل را بررسی کنید.' : error.message)
  process.exitCode = 1
}
