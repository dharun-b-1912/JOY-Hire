import { expect, test } from 'vitest'
import { navFor } from '@/lib/nav'
import type { AppRole } from '@/lib/roles'

const retention = ['Retention tracker', 'Follow-ups', 'Left employees', 'Replacements']
const finance = ['Revenue', 'Negative ledger', 'Invoices & collections']

const expected: Record<AppRole, string[]> = {
  super_admin: ['Dashboard', 'Clients', 'Vacancies', 'Placements', 'Candidates & KYC', 'Talent pool', 'Interviews', ...retention, ...finance, 'Recruiter performance', 'Reports', 'Notifications', 'Settings'],
  management: ['Dashboard', 'Clients', 'Vacancies', 'Placements', 'Candidates & KYC', 'Talent pool', 'Interviews', ...retention, ...finance, 'Recruiter performance', 'Reports', 'Notifications'],
  hr_manager: ['Dashboard', 'Clients', 'Vacancies', 'Placements', 'Candidates & KYC', 'Talent pool', 'Interviews', ...retention, 'Recruiter performance', 'Reports', 'Notifications'],
  recruiter: ['Dashboard', 'Clients', 'Vacancies', 'Placements', 'Candidates & KYC', 'Talent pool', 'Interviews', ...retention, 'Notifications'],
  accounts: ['Dashboard', 'Clients', 'Vacancies', 'Placements', ...finance, 'Reports', 'Notifications'],
  client_hr: ['My placements', 'Pending confirmations'],
}

test.each(Object.keys(expected) as AppRole[])('menu for %s', (role) => {
  expect(navFor(role).flatMap((s) => s.items.map((i) => i.label))).toEqual(expected[role])
})
