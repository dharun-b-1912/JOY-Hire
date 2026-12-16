import { expect, test } from 'vitest'
import { retentionState } from '@/lib/retention'

const p = { status: 'live', joining_date: '2026-09-01', end_date: '2026-11-29' }
test.each([
  ['2026-09-01', 'live', 1, 89],
  ['2026-11-21', 'live', 82, 8],
  ['2026-11-22', 'ending_soon', 83, 7],
  ['2026-11-29', 'ending_soon', 90, 0],
  ['2026-11-30', 'confirmation_pending', 90, 0],
])('on %s it is %s, day %i', (today, label, day, remaining) =>
  expect(retentionState(p, today)).toEqual({ label, day, remaining }))

test('completed stays completed', () =>
  expect(retentionState({ ...p, status: 'completed' }, '2027-06-01').label).toBe('completed'))
test('days served stop at the last working day', () =>
  expect(retentionState({ ...p, status: 'left_early', last_working_date: '2026-10-15' }, '2026-12-16')).toEqual({ label: 'left_early', day: 45, remaining: 45 }))
