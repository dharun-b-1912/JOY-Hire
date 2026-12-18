import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { digestFor } from '../../supabase/functions/daily-reminders/digest'

const read = (f: string) => readFileSync(f, 'utf8').replaceAll('\r\n', '\n')

test('the function’s copies of the reminder rules match the app', () => {
  expect(read('supabase/functions/daily-reminders/follow-ups.ts')).toBe(read('src/lib/follow-ups.ts'))
  expect(read('supabase/functions/daily-reminders/reminders.ts')).toBe(read('src/lib/reminders.ts').replace("'@/lib/follow-ups'", "'./follow-ups.ts'"))
})

test('each role is told only what it may see', () => {
  const list = [
    { kind: 'invoice_due', title: 'Payment for INV-1 is due', href: '/invoices/1', due: '2027-01-01', overdue: true },
    { kind: 'kyc', title: 'A KYC document is waiting', href: '/candidates/2', due: '2027-01-02', overdue: false },
  ]
  expect(digestFor('super_admin', list, '2027-01-03', 'https://x')?.subject).toBe('JOY Hire 2027-01-03: 2 to do, 1 overdue')
  expect(digestFor('hr_manager', list, '2027-01-03', 'https://x')?.text).not.toContain('INV-1')
  expect(digestFor('management', list, '2027-01-03', 'https://x')?.text).not.toContain('KYC')
  expect(digestFor('recruiter', list, '2027-01-03', 'https://x')).toBeNull()
  expect(digestFor('super_admin', [], '2027-01-03', 'https://x')).toBeNull()
})
