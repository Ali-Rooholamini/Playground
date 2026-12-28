import { spawnSync } from 'node:child_process'
import { readFileSync, statSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { validateId } from './contracts.mjs'
import { requireFile, withLock } from './files.mjs'
import { digest, fingerprint, loadLog, saveLog } from './learning-log.mjs'

function gitClient(root, extra = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1', ...extra }
  return (args, input, failure = 'اجرای Git ناموفق بود. وضعیت مخزن و دسترسی را بررسی کنید.') => {
    const run = spawnSync('git', args, {
      cwd: root, env, input, windowsHide: true, timeout: 30000, maxBuffer: 16 * 1024 * 1024
    })
    if (run.status !== 0) throw Error(failure)
    return run.stdout.toString('utf8').trimEnd()
  }
}

const names = source => source.split('\0').filter(Boolean)
const tracked = (git, ...args) => names(git(['diff', '--name-only', '-z', ...args, '--']))

function destination(git, remote) {
  const url = git(['remote', 'get-url', '--push', '--all', remote])
  if (!url || /[\r\n?#]/.test(url) || /:\/\/[^/]*@/.test(url) && !url.startsWith('ssh://git@')) {
    throw Error('یک مقصد یکتا و بدون اطلاعات ورود برای ارسال تنظیم کنید.')
  }
  if (url !== git(['remote', 'get-url', remote])) throw Error('مقصد خواندن و ارسال یکسان نیست.')
  return url
}

function begin(root, git, { session, course, branch, remote }) {
  validateId(course)
  if (loadLog(root, session)) throw Error('شناسهٔ جلسه قبلاً استفاده شده است.')
  if (!remote || !/^[a-z0-9][a-z0-9_-]*$/i.test(remote) || !branch ||
      /^(feature|fix|dev|develop|development|hotfix|release)(\/|$)/i.test(branch)) {
    throw Error('شاخه و مقصد آموزشی را با --branch و --remote مشخص کنید.')
  }
  const ref = 'refs/heads/' + branch
  git(['check-ref-format', ref])
  if (git(['symbolic-ref', 'HEAD']) !== ref) throw Error('شاخهٔ جاری با شاخهٔ آموزشی متفاوت است.')
  const base = git(['rev-parse', 'HEAD'])
  const url = destination(git, remote)
  const upstream = git(['rev-parse', '--symbolic-full-name', '@{upstream}'], undefined, 'شاخهٔ بالادست آموزشی را تنظیم کنید.')
  if (upstream !== 'refs/remotes/' + remote + '/' + branch) throw Error('شاخه و مقصد بالادست متفاوت‌اند.')
  const files = names(git(['ls-files', '-z', '--', 'courses/' + course, 'README.md', 'learning/last-session.yaml']))
  const initial = Object.fromEntries(files.filter(path => !path.includes('/resources/local/'))
    .map(path => [path, fingerprint(root, path)]))
  const dirty = [...tracked(git, '--cached'), ...tracked(git),
    ...names(git(['ls-files', '-z', '--others', '--exclude-standard', '--', 'courses/' + course, 'README.md', 'learning/last-session.yaml']))]
  const log = { session, course, branch, remote, ref, base, url, upstream, initial, dirty, files: {}, mixed: [] }
  saveLog(root, log)
  return { branch, remote, url, base, status: 'شروع محلی', dirty }
}

const privatePath = /(^|\/)(?:\.env(?:\.|$)|\.playground\/|resources\/local\/|\.ssh\/|node_modules\/|\.git\/|id_rsa|credentials|secrets?\.|.*\.(?:pem|pfx|key|p12)$)/i
const secret = /-----BEGIN [\w ]*PRIVATE KEY-----|(?:password|passwd|secret|api[_-]?key|token|رمز عبور)\s*['"]?\s*[:=]\s*['"]?[^\s'"]+|(?:gh[pousr]_|github_pat_|sk-)[\w-]{12,}|AKIA[A-Z0-9]{16}|:\/\/[^/\s:]+:[^/\s]+@/i

function checkFiles(root, git, log) {
  const files = Object.keys(log.files).sort()
  const staged = tracked(git, '--cached')
  const problems = []
  for (const path of files) {
    if (!(path.startsWith('courses/' + log.course + '/') || ['README.md', 'learning/last-session.yaml'].includes(path)) ||
        privatePath.test(path) || path.includes('\\') || /[\x00-\x1f]/.test(path)) {
      problems.push('مسیر خصوصی یا خارج از محدوده — ' + path)
      continue
    }
    const file = requireFile(root, path)
    if (statSync(file).size > 2 * 1024 * 1024) {
      problems.push('فایل بزرگ — ' + path)
      continue
    }
    const bytes = readFileSync(file)
    if (log.mixed.includes(path) || staged.includes(path) || digest(bytes) !== log.files[path]) {
      problems.push('تغییر آمیخته یا staged — ' + path)
    }
    if (bytes.includes(0) || secret.test(bytes.toString('utf8'))) problems.push('محتوای حساس یا دودویی — ' + path)
  }
  if (files.length) {
    const ignored = git(['ls-files', '-z', '--ignored', '--exclude-standard', '--cached', '--others', '--', ...files])
    for (const path of names(ignored)) problems.push('فایل ignore — ' + path)
  }
  if (problems.length) throw Error(problems.join('\n'))
  return files.filter(path => log.files[path] !== log.initial[path])
}

function createCommit(root, git, log, paths) {
  // Prepare an isolated index from HEAD. Only the exact approved entries are
  // copied back, so unrelated staged changes keep their original blob IDs.
  const temp = mkdtempSync(join(root, '.playground', 'index-'))
  try {
    const isolated = gitClient(root, { GIT_INDEX_FILE: join(temp, 'index') })
    isolated(['read-tree', log.base])
    isolated(['add', '--', ...paths])
    for (const path of paths) {
      if (fingerprint(root, path) !== log.files[path]) throw Error('تغییر هنگام ثبت — ' + path)
    }
    const changed = tracked(isolated, '--cached', log.base)
    if (!changed.length) return
    const entries = isolated(['ls-files', '--stage', '-z', '--', ...changed])
    if (entries.split('\0').some(line => line && !/^100(?:644|755) /.test(line))) throw Error('نوع فایل غیرمجاز است.')
    const tree = isolated(['write-tree'])
    const message = 'learn(' + log.course + '): ' + log.session + '\n\nLearning-Session: ' + log.session + '\n'
    const sha = git(['commit-tree', tree, '-p', log.base], message, 'نام و ایمیل Git را برای ثبت محلی بررسی کنید.')
    if (tracked(git, '--cached').some(path => paths.includes(path))) throw Error('تغییر هم‌زمان در index')
    git(['update-ref', log.ref, sha, log.base])
    git(['update-index', '-z', '--index-info'], entries)
    return sha
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

function verifyCommit(git, log, head, paths) {
  if (git(['show', '-s', '--format=%P', head]) !== log.base ||
      git(['show', '-s', '--format=%(trailers:key=Learning-Session,valueonly)', head]) !== log.session ||
      git(['show', '-s', '--format=%s', head]) !== 'learn(' + log.course + '): ' + log.session) {
    throw Error('تاریخچهٔ محلی شامل commit نامرتبط است.')
  }
  const committed = tracked(git, log.base, head)
  if (!committed.length || committed.some(path => !paths.includes(path)) || tracked(git, head).some(path => paths.includes(path))) {
    throw Error('محتوای commit با جلسه تطابق ندارد.')
  }
}

function remoteHead(git, log) {
  return git(['ls-remote', '--exit-code', '--refs', log.remote, log.ref], undefined,
    'دسترسی به شاخهٔ مقصد ناموفق بود. ارتباط و مجوز را بررسی کنید.').split('\t')[0]
}

function deliver(root, git, log, dryRun, output) {
  const { ref, url, remote, base, upstream } = log
  if (!log.closed) throw Error('هنوز رویداد پایان و گزارش معتبر ثبت نشده است.')
  if (git(['symbolic-ref', 'HEAD']) !== ref || destination(git, remote) !== url ||
      git(['rev-parse', '--symbolic-full-name', '@{upstream}']) !== upstream) throw Error('شاخه یا مقصد تغییر کرده است.')
  const head = git(['rev-parse', 'HEAD'])
  if (log.sha && head !== log.sha) throw Error('HEAD با Commit معلق متفاوت است.')
  output.files = Object.keys(log.files).filter(path => log.files[path] !== log.initial[path]).sort()
  const paths = checkFiles(root, git, log)
  if (head !== base) {
    verifyCommit(git, log, head, paths)
    output.sha = head
  }
  if (git(['rev-parse', upstream]) !== base && git(['rev-parse', upstream]) !== output.sha) {
    throw Error('شاخهٔ بالادست با مبنا اختلاف دارد. تاریخچه را بررسی کنید.')
  }
  if (!dryRun && output.sha && !log.sha) {
    log.sha = head
    saveLog(root, log)
  }
  const tip = remoteHead(git, log)
  if (tip === output.sha) {
    if (!dryRun) saveLog(root, { ...log, confirmed: true })
    return 'Push تأییدشده'
  }
  if (tip !== base) throw Error('شاخهٔ مقصد اختلاف دارد. تاریخچه را بررسی کنید.')
  if (dryRun) return 'پیش‌نمایش'
  if (!log.sha) {
    log.sha = createCommit(root, git, log, paths)
    if (!log.sha) return 'بدون تغییر'
    output.sha = log.sha
    saveLog(root, log)
  }
  try {
    git(['-c', 'push.followTags=false', 'push', '--recurse-submodules=no', remote, log.sha + ':' + ref])
  } catch {
    // The remote may already have accepted the commit despite a lost reply.
  }
  if (remoteHead(git, log) !== log.sha) throw Error('ارسال تأیید نشد. همان SHA را دوباره بررسی کنید.')
  saveLog(root, { ...log, confirmed: true })
  return 'Push تأییدشده'
}

export function sync(root, options) {
  const { session, begin: start, dryRun } = options
  validateId(session)
  const git = gitClient(root)
  if (resolve(git(['rev-parse', '--show-toplevel'])) !== resolve(root)) throw Error('از ریشهٔ Git اجرا کنید.')
  return withLock(root, 'sync-' + session, () => {
    if (start) return begin(root, git, options)
    const log = loadLog(root, session)
    if (!log) throw Error('سابقهٔ آغاز جلسه روی این دستگاه پیدا نشد.')
    validateId(log.course)
    const output = { session, course: log.course, branch: log.branch, remote: log.remote, url: log.url,
      ref: log.ref, files: [], sha: log.sha, local: 'ذخیرهٔ محلی' }
    try {
      output.status = deliver(root, git, log, dryRun, output)
    } catch (error) {
      output.status = 'معلق'
      output.reason = error.code ? 'خطای فایل — ' + error.code : error.message
    }
    return output
  })
}
