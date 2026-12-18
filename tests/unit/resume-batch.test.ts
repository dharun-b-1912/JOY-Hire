import { expect, test } from 'vitest'
import { screenResume } from '@/lib/resume-batch'

const cv = `RAVI KUMAR
Mobile: 98765 43210
Coimbatore

Work Experience
Sri Lakshmi Engineering Pvt Ltd
CNC Operator
Jan 2022 - Present

Skills: CNC, VMC
`
const vacancy = { id: 'v1', designation: 'CNC Operator', job_category: null, description: 'CNC turning', qualification: null, salary_max: null, client: 'Acme' }

test('reads a CV, its work history and the best vacancy', () => {
  const r = screenResume(cv, [{ ...vacancy, id: 'v0', designation: 'Accountant', description: null }, vacancy], '2026-12-18')
  expect(r.fields.full_name).toBe('Ravi Kumar')
  expect(r.fields.mobile).toBe('9876543210')
  expect(r.jobs).toEqual([{ employer: 'Sri Lakshmi Engineering Pvt Ltd', title: 'CNC Operator', start: '2022-01-01', end: '' }])
  expect(r.career).toMatchObject({ employers: 1, months: 60, stability: 'Stable', current: true })
  // What is saved must be what was shown.
  expect(r.fields.experience_months).toBe('60')
  expect(r.match).toMatchObject({ id: 'v1', label: 'CNC Operator · Acme' })
})

test('experience stated without dated jobs is not called a fresher', () => {
  const r = screenResume('Meena\n5 years of experience\n', [], '2026-12-18')
  expect(r.career).toMatchObject({ months: 60, stability: 'Not known' })
  expect(r.match).toBeNull()
})
