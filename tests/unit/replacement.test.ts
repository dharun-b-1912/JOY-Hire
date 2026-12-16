import { expect, test } from 'vitest'
import { chainDays } from '@/lib/replacement'

const chain = [
  { joining_date: '2027-01-01', last_working_date: '2027-01-25' },
  { joining_date: '2027-02-05', last_working_date: '2027-02-20' },
  { joining_date: '2027-03-01', last_working_date: null },
]
test('the spec example: 42 served, 18 vacant, 48 remaining', () =>
  expect(chainDays(chain, 90, '2027-03-01')).toEqual({ served: 42, vacant: 18, remaining: 48 }))
test('an empty seat keeps counting vacant days until today', () =>
  expect(chainDays(chain.slice(0, 1), 90, '2027-01-30')).toEqual({ served: 25, vacant: 5, remaining: 65 }))
test('order of the rows does not matter', () =>
  expect(chainDays([...chain].reverse(), 90, '2027-03-01')).toEqual({ served: 42, vacant: 18, remaining: 48 }))
test('remaining never goes below zero', () =>
  expect(chainDays([chain[0]], 20, '2027-01-25').remaining).toBe(0))
test('counting stops on the day a completed replacement finished its guarantee', () =>
  expect(chainDays([chain[0], { joining_date: '2027-02-05', last_working_date: null, status: 'completed', end_date: '2027-04-10' }], 90, '2027-09-01'))
    .toEqual({ served: 90, vacant: 10, remaining: 0 }))
