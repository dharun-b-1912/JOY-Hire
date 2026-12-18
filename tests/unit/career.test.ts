import { expect, test } from 'vitest'
import { career } from '@/lib/career'

const job = (start: string, end: string) => ({ start, end })

test('no jobs means fresher', () => {
  expect(career([], '2026-12-18')).toEqual({ employers: 0, months: 0, average: null, longestGap: 0, current: false, stability: 'Fresher' })
})

test('months are counted once where jobs overlap, and gaps are measured', () => {
  // Jul 2018 - Jun 2020 (24), then Sep 2020 - Dec 2026 still working (76); July and August 2020 are a gap.
  expect(career([job('2020-09-01', ''), job('2018-07-01', '2020-06-01')], '2026-12-18'))
    .toEqual({ employers: 2, months: 100, average: 50, longestGap: 2, current: true, stability: 'Stable' })
  expect(career([job('2020-01-01', '2020-12-01'), job('2020-07-01', '2020-12-01')], '2026-12-18').months).toBe(12)
})

test('short stays are flagged', () => {
  expect(career([job('2024-01-01', '2024-04-01'), job('2024-06-01', '2024-09-01')], '2026-12-18').stability).toBe('Frequent changes')
  expect(career([job('2023-01-01', '2024-03-01')], '2026-12-18').stability).toBe('Moderate')
})

test('a job with an impossible or missing start date is left out', () => {
  expect(career([job('', ''), job('2025-05-01', '2024-01-01')], '2026-12-18').employers).toBe(0)
})
