import { expect, test } from 'vitest'
import { matchVacancy, poolLine, searchPool, type PoolRow } from '@/lib/talent'

const person = (over: Partial<PoolRow>): PoolRow => ({
  id: 'x', code: 'CAN-1', full_name: 'X', mobile: '9876543210', qualification: null, specialization: null, skills: [], district: null,
  preferred_designation: null, previous_designation: null, expected_salary: null,
  pool_group: 'never', stage: null, since: null, client: null, hold_reason: null, ...over,
})
const vacancy = { designation: 'CNC Operator', job_category: null, description: 'VMC experience preferred', qualification: 'ITI or Diploma', salary_max: 22000 }

test('same role ranks above a shared skill', () => {
  const out = matchVacancy(vacancy, [person({ id: 'skill', skills: ['VMC'] }), person({ id: 'role', previous_designation: 'cnc  operator' })])
  expect(out.map((m) => m.id)).toEqual(['role', 'skill'])
  expect(out[0].reasons).toContain('Same role')
  expect(out[1].reasons).toContain('Has VMC')
})

test('a generic word like operator is not a match on its own', () => {
  expect(matchVacancy(vacancy, [person({ previous_designation: 'Press Operator' })])).toEqual([])
})

test('qualification and salary alone do not make someone fit', () => {
  expect(matchVacancy(vacancy, [person({ qualification: 'ITI', expected_salary: 15000 })])).toEqual([])
})

test('someone who expects more than the vacancy pays ranks lower and says so', () => {
  const out = matchVacancy(vacancy, [
    person({ id: 'dear', skills: ['CNC'], expected_salary: 40000 }),
    person({ id: 'ok', skills: ['CNC'], expected_salary: 20000 }),
  ])
  expect(out.map((m) => m.id)).toEqual(['ok', 'dear'])
  expect(out[1].reasons).toContain('expects ₹40,000, above the range')
})

test('a short skill does not match inside another word', () => {
  expect(matchVacancy(vacancy, [person({ skills: ['per'] })])).toEqual([])
})

test('the line under a name says why they are free, with the client only when known', () => {
  expect(poolLine(person({ pool_group: 'left', client: 'Ashok Motors', since: '2026-11-02' }))).toBe('Left Ashok Motors on 2 Nov 2026')
  expect(poolLine(person({ pool_group: 'left', since: '2026-11-02' }))).toBe('Left a job on 2 Nov 2026')
  expect(poolLine(person({ pool_group: 'not_selected', stage: 'no_show', client: 'TVS' }))).toBe('Did not turn up at TVS')
  expect(poolLine(person({ pool_group: 'in_process' }))).toBe('Being considered for another vacancy')
  expect(poolLine(person({}))).toBe('Never put forward')
})

test('search needs every word, across role, skills, qualification and district', () => {
  const rows = [person({ id: 'a', skills: ['Welding'], district: 'Krishnagiri' }), person({ id: 'b', skills: ['Welding'], district: 'Salem' })]
  expect(searchPool(rows, 'weld salem').map((r) => r.id)).toEqual(['b'])
  expect(searchPool(rows, '')).toHaveLength(2)
})
