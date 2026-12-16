import { expect, test } from 'vitest'
import { dueDays, nextDue } from '@/lib/follow-ups'

test('a 90-day guarantee', () => expect(dueDays(90)).toEqual([1, 3, 7, 15, 30, 45, 60, 75, 85, 90]))
test('a replacement owing 48 days is called on its last day too', () => expect(dueDays(48)).toEqual([1, 3, 7, 15, 30, 45, 48]))
const p = { joining_date: '2027-01-01', end_date: '2027-03-31' }
test('the first day not yet done', () =>
  expect(nextDue(p, [1], '2027-01-02')).toEqual({ day: 3, date: '2027-01-03', overdue: false }))
test('a missed day stays on the list as overdue', () =>
  expect(nextDue(p, [1], '2027-01-10')).toEqual({ day: 3, date: '2027-01-03', overdue: true }))
test('a corrected joining date moves the call', () =>
  expect(nextDue({ ...p, joining_date: '2027-01-06', end_date: '2027-04-05' }, [1], '2027-01-07')).toEqual({ day: 3, date: '2027-01-08', overdue: false }))
test('nothing left once every day is done', () =>
  expect(nextDue(p, dueDays(90), '2027-03-31')).toBeNull())
