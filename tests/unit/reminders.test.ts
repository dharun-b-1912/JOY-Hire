import { expect, test } from 'vitest'
import { remindersFor, type ReminderInput } from '@/lib/reminders'

const today = '2026-12-16'
const empty: ReminderInput = { placements: [], exits: [], cases: [], kyc: [], invoices: [], responses: [] }
const live = (end: string, over: Partial<ReminderInput['placements'][number]> = {}) => ({
  id: 'p', employee_name: 'Asha', status: 'live', joining_date: '2026-10-01', end_date: end as string | null,
  follow_ups: [1, 3, 7, 15, 30, 45, 60, 75, 85, 90].map((day) => ({ day, outcome: 'working', risk: 'low', at: '2026-12-01' })), ...over,
})
const kinds = (input: Partial<ReminderInput>) => remindersFor({ ...empty, ...input }, today).map((r) => r.kind)

test.each([
  ['2027-01-15', ['guarantee_ending']], // 30 days out
  ['2027-01-16', []], // 31 days out
  ['2026-12-16', ['guarantee_ending']], // last day
  ['2026-12-15', ['confirmation_pending']], // the day after
])('guarantee ending %s', (end, expected) => {
  expect(kinds({ placements: [live(end, { joining_date: '2026-09-01', follow_ups: Array.from({ length: 200 }, (_, i) => ({ day: i + 1, outcome: 'working', risk: 'low', at: '2026-12-01' })) })] })).toEqual(expected)
})

test('a follow-up appears on its due day and not the day before', () => {
  const p = (joining: string) => live('2027-03-30', { joining_date: joining, follow_ups: [] })
  expect(kinds({ placements: [p('2026-12-16')] })).toEqual(['follow_up'])
  expect(kinds({ placements: [p('2026-12-17')] })).toEqual([])
})

test('a call that was not answered is still due', () => {
  expect(kinds({ placements: [live('2027-03-30', { joining_date: '2026-12-16', follow_ups: [{ day: 1, outcome: 'no_answer', risk: 'low', at: '2026-12-16' }] })] })).toEqual(['follow_up'])
})

test('someone who has left produces nothing', () => {
  expect(kinds({ placements: [live('2026-12-20', { status: 'left_early', follow_ups: [] })] })).toEqual([])
})

test('a joining waiting for approval', () => {
  expect(kinds({ placements: [live('', { status: 'pending_approval', end_date: null, follow_ups: [] })] })).toEqual(['joining_approval'])
})

test('risk comes from the most recent follow-up', () => {
  const calls = (a: string, b: string) => Array.from({ length: 200 }, (_, i) => ({ day: i + 1, outcome: 'working', risk: i ? b : a, at: i ? '2026-12-01' : '2026-12-10' }))
  expect(kinds({ placements: [live('2027-03-30', { follow_ups: calls('critical', 'low') })] })).toEqual(['risk'])
  expect(kinds({ placements: [live('2027-03-30', { follow_ups: calls('low', 'critical') })] })).toEqual([])
})

test.each([
  ['2026-12-23', ['replacement_deadline']],
  ['2026-12-24', []],
])('replacement deadline %s', (deadline, expected) => {
  expect(kinds({ cases: [{ id: 'c', code: 'REP-1', deadline }] })).toEqual(expected)
})

test('exits and KYC waiting', () => {
  expect(kinds({ exits: [{ id: 'e', placement_id: 'p', last_working_date: today }], kyc: [{ id: 'k', candidate_id: 'x', created: today }] })).toEqual(['exit_approval', 'kyc'])
})

test('overdue comes first', () => {
  const out = remindersFor({ ...empty, cases: [{ id: 'a', code: 'REP-1', deadline: '2026-12-20' }, { id: 'b', code: 'REP-2', deadline: '2026-12-10' }] }, today)
  expect(out.map((r) => [r.href, r.overdue])).toEqual([['/replacements/b', true], ['/replacements/a', false]])
})

test.each([
  ["2026-12-23", 100, ["invoice_due"], false],
  ["2026-12-24", 100, [], false],
  ["2026-12-15", 100, ["invoice_due"], true],
  ["2026-12-15", 0, [], false],
])("invoice due %s with %s owed", (due_date, outstanding, expected, overdue) => {
  const out = remindersFor({ ...empty, invoices: [{ id: "i", number: "JOY/26-27/0001", due_date, outstanding }] }, today)
  expect(out.map((r) => r.kind)).toEqual(expected)
  if (out.length) expect(out[0].overdue).toBe(overdue)
})

test('a client answer nobody has dealt with is a reminder from the day it arrives', () => {
  const out = remindersFor({ ...empty, responses: [{ placement_id: 'p', day: today, name: 'Asha' }] }, today)
  expect(out).toEqual([expect.objectContaining({ kind: 'client_response', href: '/placements/p', title: expect.stringContaining('Asha') })])
})
