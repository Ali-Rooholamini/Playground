import { spawnSync } from 'node:child_process'
import { accessSync, constants, readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { destination } from './lib/remote.mjs'

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', timeout: 5000 })
  return result.status === 0 ? result.stdout.trim() : ''
}

function check(ok, label, remedy) {
  console.log(ok ? '✓ ' + label : '✗ ' + label + ' — ' + remedy)
  if (!ok) process.exitCode = 1
}

const root = git('rev-parse', '--show-toplevel')
check(git('--version'), 'Git', 'نصب Git و PATH را بررسی کنید.')
check(root && realpathSync(root) === realpathSync('.') &&
  realpathSync(fileURLToPath(new URL('../', import.meta.url))) === realpathSync('.'),
  'ریشهٔ Playground', 'از ریشهٔ کلون Playground اجرا کنید.')
check(process.versions.node.startsWith('24.'), 'Node ' + process.version, 'Node 24 را فعال کنید.')
check(process.env.npm_config_user_agent?.startsWith('npm/'), 'npm', 'npm run doctor را اجرا کنید.')
for (const path of ['AGENTS.md', '.agents/skills', '.codex/agents', 'schemas', 'templates', 'learning/catalog.yaml']) {
  try {
    accessSync(path, constants.R_OK)
    check(true, path)
  } catch {
    check(false, path, 'مسیر و مجوز خواندن را بررسی کنید.')
  }
}
for (const name of Object.keys(JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).dependencies)) {
  try {
    await import(name)
    check(true, name)
  } catch {
    check(false, name, 'از ریشه npm ci را اجرا کنید.')
  }
}
const branch = git('branch', '--show-current')
check(branch, 'شاخهٔ فعال', 'شاخهٔ آموزشی را انتخاب کنید.')
const remote = git('config', '--get', 'branch.' + branch + '.remote')
const upstream = git('rev-parse', '--symbolic-full-name', '@{upstream}')
check(branch && /^[a-z0-9][a-z0-9_-]*$/i.test(remote) && upstream === 'refs/remotes/' + remote + '/' + branch,
  'شاخهٔ بالادست هم‌نام', 'با git branch -vv مقصد را بررسی و شاخهٔ بالادست هم‌نام را تنظیم کنید.')
try {
  if (!remote || remote === '.') throw Error()
  destination(args => git(...args), remote)
  check(true, 'مقصد خواندن و ارسال یکسان')
} catch {
  check(false, 'مقصد Git', 'یک remote با نشانی یکسان خواندن و ارسال و بدون اطلاعات ورود تنظیم کنید.')
}
console.log('بررسی محلی است. دسترسی شبکه و مجوز ارسال آزموده نشد.')
