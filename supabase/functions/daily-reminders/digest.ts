import type { Reminder } from './reminders.ts'

// The same limits the app's screens use: money is not for HR managers, KYC is not for management.
const hidden: Record<string, string[]> = { super_admin: [], management: ['kyc'], hr_manager: ['invoice_due'] }
export const roles = Object.keys(hidden)

/** The day's email for one role, or null when there is nothing to say. */
export function digestFor(role: string, all: Reminder[], today: string, appUrl: string) {
  if (!Object.hasOwn(hidden, role)) return null
  const list = all.filter((r) => !hidden[role].includes(r.kind))
  if (!list.length) return null
  const overdue = list.filter((r) => r.overdue).length
  const lines = list.slice(0, 100).map((r) => `- ${r.overdue ? 'OVERDUE ' : ''}${r.title} (${r.due})\n  ${appUrl}${r.href}`)
  if (list.length > 100) lines.push(`…and ${list.length - 100} more.`)
  return {
    subject: `JOY Hire ${today}: ${list.length} to do${overdue ? `, ${overdue} overdue` : ''}`,
    text: `${lines.join('\n')}\n\nAll of them: ${appUrl}/notifications\n`,
  }
}
