import { expect, test } from 'vitest'
import { ageBucket, isBillable } from '@/lib/billing'

test.each([
  ['2026-12-20', 'Not yet due'], ['2026-12-16', 'Not yet due'], ['2026-12-15', '1–30 days'], ['2026-11-16', '1–30 days'],
  ['2026-11-15', '31–60 days'], ['2026-10-17', '31–60 days'], ['2026-10-16', '61–90 days'], ['2026-09-16', 'Over 90 days'],
])('an invoice due %s is in %s', (due, bucket) => {
  expect(ageBucket(due, '2026-12-16')).toBe(bucket)
})

const base = { status: 'live', attempt: 0, invoiceOn: 'joining', fee: 29988, recovered: false, lines: [] }
test.each([
  ['live, bills at joining', {}, true],
  ['live, bills on completion', { invoiceOn: 'completion' }, false],
  ['completed, bills on completion', { invoiceOn: 'completion', status: 'completed' }, true],
  ['left early', { status: 'left_early' }, false],
  ['left early, fee recovered', { status: 'left_early', recovered: true }, true],
  ['waiting for approval', { status: 'pending_approval' }, false],
  ['free replacement', { attempt: 1 }, false],
  ['no fee', { fee: 0 }, false],
  ['already invoiced', { lines: [{ amount: 29988, gstPercent: 18, credited: 0 }] }, false],
  ['invoiced, part credited', { lines: [{ amount: 29988, gstPercent: 18, credited: 35385.83 }] }, false],
  ['invoiced, credited in full', { lines: [{ amount: 29988, gstPercent: 18, credited: 35385.84 }] }, true],
])('%s', (_, over, expected) => {
  expect(isBillable({ ...base, ...over })).toBe(expected)
})
