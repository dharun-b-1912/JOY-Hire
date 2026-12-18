import type { AppRole } from '@/lib/roles'

const staff: AppRole[] = ['super_admin', 'management', 'hr_manager', 'recruiter', 'accounts']
const ops: AppRole[] = ['super_admin', 'management', 'hr_manager', 'recruiter']
const money: AppRole[] = ['super_admin', 'management', 'accounts']
const leads: AppRole[] = ['super_admin', 'management', 'hr_manager']

export const nav: { section: string; items: { label: string; href: string; roles: AppRole[] }[] }[] = [
  { section: 'Operations', items: [
    { label: 'Dashboard', href: '/dashboard', roles: staff },
    { label: 'Clients', href: '/clients', roles: staff },
    { label: 'Vacancies', href: '/vacancies', roles: staff },
    { label: 'Vacancy dashboard', href: '/vacancies/dashboard', roles: [...leads, 'accounts'] },
    { label: 'Placements', href: '/placements', roles: staff },
    { label: 'Candidates & KYC', href: '/candidates', roles: ops },
    { label: 'Talent pool', href: '/talent-pool', roles: ops },
    { label: 'Resume AI', href: '/resume-ai', roles: ['super_admin', 'hr_manager', 'recruiter'] },
    { label: 'Interviews', href: '/interviews', roles: ops },
  ] },
  { section: 'Recruit calls', items: [
    { label: 'Call queue', href: '/calls', roles: ops },
    { label: 'My calls', href: '/calls/log', roles: ops },
    { label: 'Audit queue', href: '/calls/audit', roles: [...leads, 'auditor'] },
  ] },
  { section: 'Retention', items: [
    { label: 'Retention tracker', href: '/retention', roles: ops },
    { label: 'Follow-ups', href: '/follow-ups', roles: ops },
    { label: 'Left employees', href: '/left', roles: ops },
    { label: 'Replacements', href: '/replacements', roles: ops },
  ] },
  { section: 'Finance', items: [
    { label: 'Revenue', href: '/revenue', roles: money },
    { label: 'Negative ledger', href: '/negative-ledger', roles: money },
    { label: 'Invoices & collections', href: '/invoices', roles: money },
    { label: 'Costs & profit', href: '/costs', roles: money },
  ] },
  { section: 'Management', items: [
    { label: 'Activity', href: '/activity', roles: leads },
    { label: 'Recruiter performance', href: '/recruiter-performance', roles: leads },
    { label: 'Reports', href: '/reports', roles: [...leads, 'accounts'] },
    { label: 'Notifications', href: '/notifications', roles: staff },
    { label: 'Settings', href: '/settings', roles: ['super_admin'] },
  ] },
  { section: 'Client portal', items: [
    { label: 'My placements', href: '/portal/placements', roles: ['client_hr'] },
    { label: 'Pending confirmations', href: '/portal/confirmations', roles: ['client_hr'] },
  ] },
]

export function navFor(role: AppRole): { section: string; items: { label: string; href: string }[] }[] {
  return nav
    .map(({ section, items }) => ({
      section,
      items: items.filter((i) => i.roles.includes(role)).map(({ label, href }) => ({ label, href })),
    }))
    .filter((s) => s.items.length > 0)
}
