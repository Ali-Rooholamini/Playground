import { parseArgs } from 'node:util'
import { sync } from './lib/sync.mjs'

try {
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      session: { type: 'string' }, course: { type: 'string' },
      branch: { type: 'string' }, remote: { type: 'string' },
      begin: { type: 'boolean' }, 'dry-run': { type: 'boolean' }
    }
  })
  if (!values.session || tokens.length !== Object.keys(values).length ||
      (values.begin ? !values.course || values['dry-run'] : values.course || values.branch || values.remote)) {
    throw Error('گزینه‌های --session و --begin را طبق docs/sync.md بررسی کنید.')
  }
  const output = sync(process.cwd(), { ...values, dryRun: values['dry-run'] })
  console.log(JSON.stringify(output, null, 2))
  if (output.reason) process.exitCode = 1
} catch (error) {
  console.error(error.code ? 'خطای ورودی یا فایل، docs/sync.md را بررسی کنید.' : error.message)
  process.exitCode = 1
}
