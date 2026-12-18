import { nextDue } from '@/lib/follow-ups'

export type ReminderInput = {
  placements: { id: string; employee_name: string; status: string; joining_date: string; end_date: string | null; follow_ups: { day: number; outcome: string; risk: string; at: string }[] }[]
  exits: { id: string; placement_id: string; last_working_date: string }[]
  cases: { id: string; code: string; deadline: string }[]
  kyc: { id: string; candidate_id: string; created: string }[]
  invoices: { id: string; number: string; due_date: string; outstanding: number }[]
  responses: { placement_id: string; day: string; name: string }[]
  callDays?: number[]
}
export type Reminder = { kind: string; title: string; href: string; due: string; overdue: boolean }

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10)

/** What needs someone's attention on `today`, overdue first. Nothing is stored: it is all derived from dates. */
export function remindersFor(input: ReminderInput, today: string): Reminder[] {
  const out: Reminder[] = []
  const add = (kind: string, title: string, href: string, due: string, overdue = due < today) => out.push({ kind, title, href, due, overdue })
  for (const p of input.placements) {
    const href = `/placements/${p.id}`
    if (p.status === 'pending_approval') add('joining_approval', `Approve the joining of ${p.employee_name}`, href, p.joining_date)
    if (p.status !== 'live' || !p.end_date) continue
    if (p.end_date < today) add('confirmation_pending', `Confirm with the client that ${p.employee_name} completed the guarantee`, href, p.end_date)
    else if (p.end_date <= addDays(today, 30)) add('guarantee_ending', `${p.employee_name}'s guarantee ends`, href, p.end_date)
    const call = nextDue({ joining_date: p.joining_date, end_date: p.end_date }, p.follow_ups.filter((f) => f.outcome !== 'no_answer').map((f) => f.day), today, input.callDays)
    if (call && call.date <= today) add('follow_up', `Day ${call.day} call to ${p.employee_name}`, '/follow-ups', call.date)
    const last = p.follow_ups.reduce<(typeof p.follow_ups)[number] | null>((a, f) => (!a || f.at > a.at ? f : a), null)
    if (last && (last.risk === 'high' || last.risk === 'critical')) add('risk', `${p.employee_name} is at ${last.risk} risk of leaving`, href, today)
  }
  for (const e of input.exits) add('exit_approval', 'Approve or reject a recorded exit', `/placements/${e.placement_id}`, e.last_working_date, false)
  for (const c of input.cases) if (c.deadline <= addDays(today, 7)) add('replacement_deadline', `Replacement ${c.code} is due`, `/replacements/${c.id}`, c.deadline)
  for (const k of input.kyc) add('kyc', 'A KYC document is waiting to be verified', `/candidates/${k.candidate_id}`, k.created, false)
  for (const i of input.invoices) if (i.outstanding > 0 && i.due_date <= addDays(today, 7)) add('invoice_due', i.due_date < today ? `Payment for ${i.number} is overdue` : `Payment for ${i.number} is due`, `/invoices/${i.id}`, i.due_date)
  for (const r of input.responses) add('client_response', `The client has sent an answer about ${r.name}`, `/placements/${r.placement_id}`, r.day)
  return out.sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.due.localeCompare(b.due))
}
