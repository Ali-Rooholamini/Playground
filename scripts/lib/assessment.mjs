const intervals = { introduced: 2, assisted: 3, independent: 7, proficient: 14, mastered: 30 }
const tehran = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran', dateStyle: 'short' })

export function localDate(time) {
  return tehran.format(new Date(time))
}

function after(day, days) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function schedule(progress, day, reason, days = intervals[progress.mastery]) {
  progress.next_review = after(day, days)
  progress.review_reason = reason
}

export function reviewQueue({ lessons }, progress) {
  const items = []
  for (const { id } of lessons) {
    const entry = progress.lessons[id]
    if (entry?.next_review) items.push({
      lesson_id: id, due: entry.next_review, reason: entry.review_reason ?? 'مرور درس', mastery: entry.mastery
    })
  }
  return items.sort((a, b) => a.due.localeCompare(b.due))
}

export function suggestions(item, progress, now = Date.now()) {
  const today = localDate(now)
  const groups = new Map()
  for (const entry of reviewQueue(item, progress)) {
    if (entry.due > today) break
    const lesson = item.lessons.find(l => l.id === entry.lesson_id)
    const key = after(entry.due, 14) <= today ? JSON.stringify(lesson.objectives.toSorted()) : entry.lesson_id
    if (groups.has(key)) groups.get(key).related.push(entry.lesson_id)
    else groups.set(key, { ...entry, related: [], minutes: 3, required: lesson.required })
  }
  return [...groups.values()].sort((a, b) => Number(b.required) - Number(a.required)).slice(0, 3)
}

export function exerciseTransition(record, input) {
  const { activity: a, event_id } = input
  const { state, item } = record
  const lesson_id = a.lesson_id ?? state.lesson_id
  if (lesson_id !== state.lesson_id && (a.mode !== 'review' || state.return_to)) {
    throw Error('برای مرور درس دیگر از مبدأ اصلی شروع کنید.')
  }
  const lesson = item.history.find(l => l.id === lesson_id)
  if (!lesson || a.rubric.some(c => !lesson.objectives.includes(c.objective))) {
    throw Error('هدف معیار باید متعلق به درس انتخابی باشد.')
  }
  if (new Set(a.rubric.map(c => c.id)).size !== a.rubric.length) throw Error('شناسهٔ معیار تکراری است.')
  const continuing = state.return_to && state.mode === a.mode
  const enter = !continuing && (a.mode !== 'exercise' || state.awaiting_confirmation)
  const mockNext = continuing && a.mode === 'mock' && state.stage === 'awaiting-review'
  if (!enter && !mockNext && ['awaiting-review', 'awaiting-answer'].includes(state.stage)) {
    throw Error('ابتدا پاسخ و بررسی تمرین باز را کامل کنید.')
  }
  if (state.return_to && !continuing) throw Error('ابتدا به مبدأ برگردید.')
  return {
    ...input, action: enter ? 'enter' : 'checkpoint',
    change: {
      lesson_id, mode: a.mode, stage: 'awaiting-answer', exercise_id: event_id,
      pending_question: a.question, next_action: 'فقط پاسخ همین سؤال را بگیر.'
    }
  }
}

function currentTask(record, state) {
  const task = record.tasks?.get(state?.exercise_id)
  return task && task.lesson_id === state.lesson_id ? task : undefined
}

export function checkAssessmentAction(record, input) {
  const { action, activity, reports, decision } = input
  const { state } = record
  if (reports && action !== 'review') throw Error('گزارش فقط برای review مجاز است.')
  if (decision && !['next-lesson', 'finish-lesson'].includes(action)) throw Error('تصمیم فقط در پایان درس مجاز است.')
  if (action === 'finish-lesson' && !decision) throw Error('تصمیم پایان درس را ثبت کنید.')
  const task = currentTask(record, state)
  if (!task) return
  if (state.mode === 'mock' && state.reviewed_at && ['review', 'answer'].includes(action)) {
    throw Error('مصاحبه پایان یافته است. برای تلاش تازه سؤال دیگری ثبت کنید.')
  }
  if (action === 'review' && task.activity.kind === 'exercise' && !reports) {
    throw Error('گزارش همهٔ معیارهای تمرین لازم است.')
  }
  if (state.mode === 'mock' && !state.reviewed_at &&
      !['pause', 'switch', 'end', 'resume', 'return', 'review', 'answer'].includes(action) &&
      !(activity?.kind === 'exercise' && activity.mode === 'mock')) {
    throw Error('تا پایان مصاحبهٔ آزمایشی فقط سؤال و پاسخ ثبت کنید.')
  }
}

function assess(record, task, report, progress, day, event) {
  const { rubric, question } = task.activity
  const criteria = rubric ?? [{ id: 'quick', criterion: task.activity.criteria }]
  const findings = new Map(report.criteria.map(f => [f.id, f]))
  if (findings.size !== report.criteria.length || criteria.length !== findings.size ||
      criteria.some(c => !findings.has(c.id))) throw Error('برای هر معیار دقیقاً یک یافته لازم است.')
  const { attempt_id } = report
  const attempt = task.attempt
  if (!attempt || attempt.id !== attempt_id || attempt.reviewed) throw Error('شناسهٔ تلاش با نسخهٔ منتظر بررسی سازگار نیست.')
  const { evidence } = record.events.get(attempt_id)
  const passed = report.criteria.every(f => f.outcome === 'met')
  const history = record.reviews ??= []
  const prior = history.filter(r => r.lesson_id === task.lesson_id)
  const normalized = question.normalize().trim().replace(/\s+/g, ' ')
  const repeated = prior.some(r => r.question === normalized || r.evidence.sha256 === evidence.sha256) ||
    [...record.tasks.values()].some(t => t.id !== task.id && t.lesson_id === task.lesson_id &&
      t.activity.question.normalize().trim().replace(/\s+/g, ' ') === normalized && t.hint !== 'H0')
  let result = 'unknown'
  if (passed) {
    if (attempt.hint !== 'H0') result = 'assisted'
    else if (!repeated) {
      result = 'independent'
      const earlier = prior.findLast(r => r.mode !== 'quick-practice' &&
        ['independent', 'proficient', 'mastered'].includes(r.result) &&
        criteria.some(c => r.criteria.some(previous => previous.objective === c.objective)))
      if (earlier && report.defense) result = 'proficient'
      if (earlier && report.transfer && earlier.day < day) result = 'mastered'
    }
  }
  const path = evidence.path.split('/').slice(0, -3).join('/') + '/review.md'
  const entry = {
    lesson_id: task.lesson_id, exercise_id: task.id, mode: task.activity.mode ?? 'quick-practice',
    event_id: event.checkpoint.event_id, day, question: normalized, criteria, evidence, path,
    hint: attempt.hint, result, passed, report
  }
  history.push(entry)
  attempt.reviewed = true
  const witness = 'context/events/' + entry.event_id + '.yaml'
  if (!progress.evidence.includes(witness)) progress.evidence.push(witness)
  if (!rubric) return
  const met = new Set(progress.objectives_met)
  for (const objective of new Set(criteria.map(c => c.objective))) {
    const matching = criteria.filter(c => c.objective === objective)
    if (matching.every(c => findings.get(c.id).outcome === 'met')) met.add(objective)
    else met.delete(objective)
  }
  progress.objectives_met = [...met]
  if (!passed) {
    progress.mastery = 'unknown'
    schedule(progress, day, 'نیاز به بررسی مجدد — ' + report.next_test, 1)
  } else if (result !== 'unknown') {
    progress.mastery = result
    const days = result === 'independent' && prior.at(-1)?.result === result ? 14 : intervals[result]
    schedule(progress, day, report.next_test, days)
  } else {
    schedule(progress, day, 'سنجش با مسئلهٔ تازه — ' + report.next_test, 1)
  }
}

function finishLesson(record, checkpoint) {
  const { lesson_id } = record.state
  const progress = record.progress.lessons[lesson_id]
  if (checkpoint.decision.status === 'completed') {
    const lesson = record.item.history.find(l => l.id === lesson_id)
    const latest = record.reviews?.findLast(r => r.lesson_id === lesson_id && r.mode !== 'quick-practice')
    const summary = record.activities?.findLast(a => a.lesson_id === lesson_id && a.activity.kind === 'summary')
    if (!latest?.passed || !summary || !lesson.objectives.every(o => progress.objectives_met.includes(o)) ||
        record.events.get(summary.event_id).checkpoint.expected_revision < record.events.get(latest.event_id).checkpoint.expected_revision) {
      throw Error('برای تکمیل، ارزیابی معتبر همهٔ هدف‌ها و جمع‌بندی پس از آن لازم است.')
    }
  }
  progress.status = checkpoint.decision.status
}

export function recordAssessment(record, event, state, progress) {
  const { checkpoint, updated_at, evidence } = event
  const { action, activity, event_id, reports, actual_minutes } = checkpoint
  const day = localDate(updated_at)
  if (checkpoint.decision) finishLesson(record, checkpoint)
  if (actual_minutes) {
    const timed = action === 'next-lesson' ? record.progress.lessons[record.state.lesson_id] : progress
    timed.actual_minutes = (timed.actual_minutes ?? 0) + actual_minutes
  }
  if (activity?.kind === 'section' && !progress.next_review && progress.mastery === 'introduced') {
    schedule(progress, day, 'یادآوری اولیه')
  }
  if (['quick', 'exercise'].includes(activity?.kind)) {
    record.tasks ??= new Map()
    record.tasks.set(event_id, { id: event_id, lesson_id: state.lesson_id, activity, hint: 'H0' })
    if (activity.mode === 'mock') (record.mock ??= []).push(event_id)
  }
  const task = currentTask(record, state)
  if (task && activity?.kind === 'hint' && task.hint < activity.level) task.hint = activity.level
  if (task && evidence) {
    task.attempt = { id: event_id, hint: task.hint }
    progress.max_hint ??= 'H0'
  }
  if (reports) {
    if (!task) throw Error('ابتدا صورت و معیارهای تمرین را ثبت کنید.')
    const tasks = state.mode === 'mock' ? record.mock.map(id => record.tasks.get(id)) : [task]
    if (tasks.length !== reports.length) throw Error('گزارش همهٔ پاسخ‌های این ارزیابی را به ترتیب بدهید.')
    tasks.forEach((entry, i) => assess(record, entry, reports[i], progress, day, event))
    const failed = record.reviews.slice(-tasks.length).filter(r => !r.passed && r.mode !== 'quick-practice')
    if (failed.length && tasks.length > 1) {
      const unresolved = new Set(failed.flatMap(r => r.criteria.filter(c =>
        r.report.criteria.find(f => f.id === c.id).outcome !== 'met').map(c => c.objective)))
      progress.objectives_met = progress.objectives_met.filter(o => !unresolved.has(o))
      progress.mastery = 'unknown'
      schedule(progress, day, 'نیاز به بررسی مجدد — ' + failed[0].report.next_test, 1)
    }
    if (state.mode === 'mock') record.mock = null
  }
  if (action === 'return') record.mock = null
}
