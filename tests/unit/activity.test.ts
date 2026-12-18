import { expect, test } from 'vitest'
import { describeActivity, parseDays } from '@/lib/activity'
import { dueDays, nextDue } from '@/lib/follow-ups'

const row = { table_name: 'candidates', action: 'INSERT', was: null, status: null }

test('says in plain words what happened', () => {
  expect(describeActivity(row)).toBe('Added a candidate')
  expect(describeActivity({ table_name: 'applications', action: 'UPDATE', was: 'screening_pending', status: 'shortlisted' })).toBe('Moved an application to shortlisted')
  expect(describeActivity({ table_name: 'vacancies', action: 'UPDATE', was: 'open', status: 'open' })).toBe('Updated a vacancy')
  expect(describeActivity({ table_name: 'calls', action: 'INSERT', was: null, status: 'no_answer' })).toBe('Logged a call: no answer')
})

test('reads a list of follow-up days, sorted and without repeats', () => {
  expect(parseDays('30, 1,7, 7')).toEqual([1, 7, 30])
  expect(parseDays('')).toBeNull()
  expect(parseDays('1, two')).toBeNull()
  expect(parseDays('0, 5')).toBeNull()
})

test('follow-ups follow the schedule set by the admin', () => {
  expect(dueDays(90, [10, 40, 120])).toEqual([10, 40, 90])
  expect(nextDue({ joining_date: '2027-01-01', end_date: '2027-03-31' }, [], '2027-01-01', [10])).toEqual({ day: 10, date: '2027-01-10', overdue: false })
})
