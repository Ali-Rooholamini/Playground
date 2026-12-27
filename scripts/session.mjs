import { parseArgs } from 'node:util'
import { relative, resolve } from 'node:path'
import { checkpointFile, resume } from './lib/session.mjs'

try {
  const [action, ...args] = process.argv.slice(2)
  const { values, tokens } = parseArgs({
    args, tokens: true, options: { input: { type: 'string' }, course: { type: 'string' } }
  })
  const { input, course } = values
  if (tokens.length !== Object.keys(values).length ||
      (action === 'checkpoint' ? !input || course !== undefined :
        action !== 'resume' || input !== undefined || course === '')) {
    throw Error('فرمان و آرگومان را طبق docs/context-management.md بررسی کنید.')
  }
  const repo = resolve(import.meta.dirname, '..')
  const cwd = process.cwd()
  const root = relative(repo, cwd).split(/[\\/]/)[0] === 'courses' ? repo : cwd
  const from = process.env.npm_lifecycle_event === action ? process.env.INIT_CWD ?? cwd : cwd
  const result = action === 'checkpoint' ? checkpointFile(root, input) : resume(root, course, from)
  console.log(JSON.stringify(result))
} catch (error) {
  if (error.code?.startsWith('ERR_PARSE_ARGS')) {
    console.error('آرگومان نامعتبر است. docs/context-management.md را ببینید.')
  } else {
    console.error(error.code ? 'خطای فایل ' + error.code + ' — مسیر و دسترسی را بررسی کنید.' : error.message)
  }
  process.exitCode = 1
}
