import { reviewQueue } from './assessment.mjs'
import { serializeData } from './contracts.mjs'

export function assessmentQueue(record) {
  return serializeData('review-queue', { schema_version: 1, items: reviewQueue(record.item, record.progress) })
}

function fullReport(review) {
  const { report, criteria, evidence, hint, result, event_id, question, day, passed } = review
  const lines = [
    '## تلاش ' + report.attempt_id + ' · ' + day + ' · ' + event_id,
    question, 'نسخهٔ پاسخ — ' + evidence.path, 'SHA-256 — ' + evidence.sha256,
    'کمک تا زمان پاسخ — ' + hint + ' · ' + (passed ? 'موفق' : 'نیاز به بازآزمون') + ' · ' + result,
    'ارزیاب — ' + (report.reviewer === 'teacher' ? 'مدرس، بدون ارزیابی مستقل' : report.reviewer),
    'آزمون‌ها — ' + report.tests
  ]
  for (const criterion of criteria) {
    const f = report.criteria.find(f => f.id === criterion.id)
    lines.push('### ' + criterion.id + ' · ' + criterion.criterion + ' · ' + f.outcome,
      'هدف — ' + (criterion.objective ?? 'تمرین کوتاه'), 'محل — ' + f.reference, f.finding,
      'اولویت — ' + f.priority + ' · اطمینان — ' + f.confidence, 'راهنمایی پیشنهادی — ' + f.hint)
  }
  if (report.defense) lines.push('دفاع از تصمیم — ' + report.defense)
  if (report.transfer) lines.push('انتقال — ' + report.transfer)
  lines.push('بررسی‌نشده — ' + (report.unchecked.join('، ') || 'ندارد'), 'آزمون بعدی — ' + report.next_test)
  return lines.join('\n\n')
}

export function assessmentDocuments(record, append) {
  if (!record.state) return
  const knowledge = 'context/knowledge.md'
  const weaknesses = 'context/weaknesses.md'
  append(knowledge, '# دانسته‌ها و شواهد')
  append(weaknesses, '# موارد نیازمند مرور')
  for (const [id, entry] of Object.entries(record.progress.lessons)) {
    append(knowledge, '## ' + id + ' · ' + entry.mastery, entry.objectives_met.join('، '), ...entry.evidence)
  }
  const latest = new Map()
  for (const review of record.reviews ?? []) {
    const report = fullReport(review)
    append(review.path, report)
    const folder = ['interview', 'mock'].includes(review.mode) ? 'interviews' : 'checkpoints'
    append('assessments/' + folder + '/' + review.event_id + '.md', report)
    for (const criterion of review.criteria) {
      const key = review.lesson_id + '/' + (criterion.objective ?? review.exercise_id)
      const finding = review.report.criteria.find(f => f.id === criterion.id)
      if (latest.get(key)?.event !== review.event_id) latest.set(key, { event: review.event_id, lines: [] })
      if (finding.outcome !== 'met') latest.get(key).lines.push(
        '- ' + finding.outcome + ' · ' + finding.finding + ' · ' + review.path + ' · ' + review.report.attempt_id,
        'آزمون بعدی — ' + review.report.next_test)
    }
  }
  for (const [key, { lines }] of latest) if (lines.length) append(weaknesses, '## ' + key, ...lines)
}
