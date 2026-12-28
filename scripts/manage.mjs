import { parseArgs } from 'node:util'
import { changeCourse } from './lib/roadmap.mjs'
import { memory } from './lib/memory.mjs'

try {
  const [command, ...args] = process.argv.slice(2)
  const course = command === 'course'
  if (!course && command !== 'memory') throw Error('فرمان مدیریت را بررسی کنید.')
  const action = course ? undefined : args.shift()
  const keys = course ? ['course', 'revision', 'status'] : ['input']
  const { values, tokens } = parseArgs({
    args, tokens: true, options: Object.fromEntries(keys.map(key => [key, { type: 'string' }]))
  })
  if (tokens.length !== Object.keys(values).length ||
      (course ? !values.course : ['list', 'rebuild'].includes(action) && values.input !== undefined)) {
    throw Error('آرگومان‌ها را طبق docs/course-management.md بررسی کنید.')
  }
  const root = process.cwd()
  const output = course ? changeCourse(root, values.course, values.revision, values.status) :
    memory(root, action, values.input)
  console.log(JSON.stringify(output, null, 2))
} catch (error) {
  console.error(error.code ? 'خطای اجرا — ' + error.code + ' · مسیر و آرگومان را بررسی کنید.' : error.message)
  process.exitCode = 1
}
