import { expect, test } from 'vitest'
import { navFor } from '@/lib/nav'
import type { AppRole } from '@/lib/roles'

const retention = ['Retention tracker', 'Follow-ups', 'Left employees', 'Replacements']
const calls = ['Call queue', 'My calls', 'Audit queue']
const finance = ['Revenue', 'Negative ledger', 'Invoices & collections', 'Costs & profit']

const expected: Record<AppRole, string[]> = {
  super_admin: ['Dashboard', 'Clients', 'Vacancies', 'Vacancy dashboard', 'Placements', 'Candidates & KYC', 'Talent pool', 'Resume AI', 'Interviews', ...calls, ...retention, ...finance, 'Activity', 'Recruiter performance', 'Reports', 'Notifications', 'Settings'],
  management: ['Dashboard', 'Clients', 'Vacancies', 'Vacancy dashboard', 'Placements', 'Candidates & KYC', 'Talent pool', 'Interviews', ...calls, ...retention, ...finance, 'Activity', 'Recruiter performance', 'Reports', 'Notifications'],
  hr_manager: ['Dashboard', 'Clients', 'Vacancies', 'Vacancy dashboard', 'Placements', 'Candidates & KYC', 'Talent pool', 'Resume AI', 'Interviews', ...calls, ...retention, 'Activity', 'Recruiter performance', 'Reports', 'Notifications'],
  recruiter: ['Dashboard', 'Clients', 'Vacancies', 'Placements', 'Candidates & KYC', 'Talent pool', 'Resume AI', 'Interviews', 'Call queue', 'My calls', ...retention, 'Notifications'],
  accounts: ['Dashboard', 'Clients', 'Vacancies', 'Vacancy dashboard', 'Placements', ...finance, 'Reports', 'Notifications'],
  auditor: ['Audit queue'],
  client_hr: ['My placements', 'Pending confirmations'],
}

test.each(Object.keys(expected) as AppRole[])('menu for %s', (role) => {
  expect(navFor(role).flatMap((s) => s.items.map((i) => i.label))).toEqual(expected[role])
})
