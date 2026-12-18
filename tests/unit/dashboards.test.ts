import { expect, test } from 'vitest'
import { byClient, clientRetention, documentCounts, monthlySummary, stageCounts, lastMonths, monthlyMoney, toBeSecured, vacancyFill, type MoneyRow, profitByMonth } from '@/lib/dashboards'

const money = (kind: string, amount: number, at: string, client = 'a', status = 'live', end_date = '2027-02-10'): MoneyRow =>
  ({ kind, amount, at, placements: { client_id: client, status, end_date, clients: { name: client.toUpperCase() } } })

test('the last months, oldest first, across a year end', () => {
  expect(lastMonths('2027-02-15', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
})

test('fees and reversals by the month recorded in India, secured entries not counted twice', () => {
  const rows = [
    money('fee', 1000, '2026-11-30T20:00:00Z'), // already 1 December in India
    money('correction', -100, '2026-12-05T06:00:00Z'),
    money('secured', 900, '2026-12-06T06:00:00Z'),
    money('reversal', -400, '2026-12-07T06:00:00Z'),
    money('fee', 50, '2025-01-01T06:00:00Z'),
  ]
  expect(monthlyMoney(rows, ['2026-11', '2026-12'])).toEqual([
    { month: '2026-11', fees: 0, reversed: 0 },
    { month: '2026-12', fees: 900, reversed: 400 },
  ])
})

test('money by client, biggest net first', () => {
  const rows = [money('fee', 100, '2026-12-01', 'a'), money('fee', 500, '2026-12-01', 'b'), money('reversal', -100, '2026-12-02', 'b'), money('secured', 500, '2026-12-03', 'b')]
  expect(byClient(rows)).toEqual([
    { name: 'B', fees: 500, reversed: 100, net: 400 },
    { name: 'A', fees: 100, reversed: 0, net: 100 },
  ])
})

test('fees still under guarantee, by the month the guarantee ends', () => {
  const rows = [
    money('fee', 100, '2026-12-01', 'a', 'live', '2027-03-01'),
    money('fee', 200, '2026-12-01', 'a', 'live', '2027-01-20'),
    money('correction', -50, '2026-12-02', 'a', 'live', '2027-01-20'),
    money('fee', 999, '2026-12-01', 'a', 'completed', '2027-01-05'),
  ]
  expect(toBeSecured(rows)).toEqual([{ month: '2027-01', amount: 150 }, { month: '2027-03', amount: 100 }])
})

test('client retention counts only finished guarantees and ignores free replacements', () => {
  const p = (status: string, attempt = 0) => ({ client_id: 'a', status, attempt, clients: { name: 'A' } })
  expect(clientRetention([p('live'), p('completed'), p('completed'), p('left_early'), p('left_early', 1), p('rejected')])).toEqual([
    { name: 'A', joinings: 4, live: 1, completed: 2, left_early: 1, percent: 67 },
  ])
  expect(clientRetention([p('live')])[0].percent).toBeNull()
})

test('a seat is filled while the person is still there, and never counts above the headcount', () => {
  const v = (id: string, status: string, headcount: number, department = 'Sales', priority = 'normal') =>
    ({ id, status, headcount, department, priority, designation: id, recruiter_id: null, clients: { name: 'A' } })
  const placed = (vacancy_id: string, status: string, last_working_date: string | null = null) => ({ vacancy_id, status, last_working_date })
  const r = vacancyFill(
    [v('v1', 'open', 3, 'Sales', 'urgent'), v('v2', 'closed', 1, 'HR'), v('v3', 'cancelled', 5)],
    [placed('v1', 'live'), placed('v1', 'completed', '2026-12-01'), placed('v1', 'left_early', '2026-12-01'), placed('v2', 'completed'), placed('v2', 'live')],
  )
  expect(r).toMatchObject({ positions: 4, filled: 2, toFill: 2, percent: 50 })
  expect(r.departments).toEqual([
    { name: 'A · HR', positions: 1, filled: 1, toFill: 0 },
    { name: 'A · Sales', positions: 3, filled: 1, toFill: 2 },
  ])
  expect(r.open.map((x) => [x.id, x.left])).toEqual([['v1', 2]])
})

test('funnel counts each vacancy’s applications by stage, in the order of the stages given', () => {
  const apps = [{ vacancy_id: 'v1', stage: 'joined' }, { vacancy_id: 'v1', stage: 'registered' }, { vacancy_id: 'v1', stage: 'joined' }, { vacancy_id: 'v2', stage: 'rejected' }]
  expect(stageCounts(apps, ['registered', 'joined', 'rejected'])('v1')).toEqual([1, 2, 0])
  expect(stageCounts(apps, ['registered', 'joined', 'rejected'])('none')).toEqual([0, 0, 0])
})

test('monthly summary counts approved joinings by joining month, without free replacements', () => {
  const p = (joining_date: string, status: string, attempt = 0) => ({ joining_date, status, attempt })
  expect(monthlySummary([p('2027-02-01', 'live'), p('2027-01-31', 'left_early'), p('2027-01-02', 'completed'), p('2027-01-03', 'live', 1), p('2027-01-04', 'pending_approval'), p('2027-01-05', 'rejected')])).toEqual([
    { month: '2027-01', joinings: 2, live: 0, completed: 1, left_early: 1 },
    { month: '2027-02', joinings: 1, live: 1, completed: 0, left_early: 0 },
  ])
})

test('documents per candidate: verified, rejected or to be sent again, and everything else waiting', () => {
  const d = (candidate_id: string, status: string) => ({ candidate_id, status })
  const count = documentCounts([d('a', 'verified'), d('a', 'rejected'), d('a', 'resubmission_required'), d('a', 'submitted'), d('a', 'under_verification')])
  expect(count('a')).toEqual({ verified: 1, waiting: 2, rejected: 2 })
  expect(count('b')).toEqual({ verified: 0, waiting: 0, rejected: 0 })
})

test('profit is fees less costs by month, without counting secured twice', () => {
  const ledger = [
    { kind: 'fee', amount: 1000, at: '2027-01-31T20:00:00Z' }, // 1 February in India
    { kind: 'secured', amount: 1000, at: '2027-02-10T00:00:00Z' },
    { kind: 'reversal', amount: -200, at: '2027-02-11T00:00:00Z' },
  ]
  expect(profitByMonth(ledger, [{ spent_on: '2027-02-05', amount: 300 }, { spent_on: '2027-01-05', amount: 50 }])).toEqual([
    { month: '2027-01', fees: 0, costs: 50, profit: -50 },
    { month: '2027-02', fees: 800, costs: 300, profit: 500 },
  ])
})
