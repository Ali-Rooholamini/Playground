import { parseArgs } from 'node:util'
import { courseCommand } from './lib/creation.mjs'

try {
  const [action, ...args] = process.argv.slice(2)
  const { values, tokens } = parseArgs({
    args, tokens: true, options: { draft: { type: 'string' }, revision: { type: 'string' } }
  })
  if (!values.draft ||
      tokens.length !== Object.keys(values).length ||
      (action === 'draft' ? values.revision !== undefined : !values.revision)) {
    throw Error('فرمان، مسیر --draft و نسخهٔ --revision را طبق docs/create-course.md بررسی کنید.')
  }
  console.log(JSON.stringify(courseCommand(process.cwd(), action, values)))
} catch (error) {
  if (error.code?.startsWith('ERR_PARSE_ARGS')) {
    console.error('آرگومان نامعتبر است. نمونهٔ فرمان را در docs/create-course.md ببینید.')
  } else {
    console.error(error.code ? 'خطای فایل ' + error.code + ' — دسترسی و مسیر را بررسی کنید.' : error.message)
  }
  process.exitCode = 1
}
