export function destination(git, remote) {
  const url = git(['remote', 'get-url', '--push', '--all', remote])
  if (!url || /[\r\n?#]/.test(url) || /:\/\/[^/]*@/.test(url) && !url.startsWith('ssh://git@')) {
    throw Error('یک مقصد یکتا و بدون اطلاعات ورود برای ارسال تنظیم کنید.')
  }
  if (url !== git(['remote', 'get-url', remote])) throw Error('مقصد خواندن و ارسال یکسان نیست.')
  return url
}
