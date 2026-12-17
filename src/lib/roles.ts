export type AppRole = 'super_admin' | 'management' | 'hr_manager' | 'recruiter' | 'accounts' | 'auditor' | 'client_hr'

export const roleLabels: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  management: 'Management',
  hr_manager: 'HR Manager',
  recruiter: 'Recruiter',
  accounts: 'Accounts',
  auditor: 'Quality Auditor',
  client_hr: 'Client HR',
}
