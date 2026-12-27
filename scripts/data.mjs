import { validate, dashboard } from './lib/views.mjs'

try {
  const [command, ...args] = process.argv.slice(2)
  if (args.length || !['validate', 'dashboard'].includes(command)) {
    throw Error('از ریشهٔ مخزن npm run validate یا npm run dashboard را بدون آرگومان اجرا کنید.')
  }
  if (command === 'validate') {
    validate(process.cwd())
    console.log('قراردادها، ارجاع‌ها و نماها معتبرند.')
  } else {
    const paths = dashboard(process.cwd())
    console.log(paths.length ? paths.join('\n') : 'نماها بدون تغییرند.')
  }
} catch (error) {
  console.error(error.code ? 'خطای فایل ' + error.code + ' — دسترسی و مسیر را بررسی کنید.' : error.message)
  process.exitCode = 1
}
