import type { AppRole } from '@/lib/roles'
import { today } from '@/lib/form'
import { remindersFor, type Reminder, type ReminderInput } from '@/lib/reminders'
import { createClient } from '@/lib/supabase/server'

/** The signed-in user's reminders. Which rows they cover is decided by row-level security. */
export async function loadReminders(role: AppRole): Promise<Reminder[]> {
  if (role === 'client_hr') return []
  const db = await createClient()
  let invoices: ReminderInput['invoices'] = []
  if (role === 'super_admin' || role === 'management' || role === 'accounts') {
    const { data, error } = await db.from('invoice_balances').select('id, number, due_date, outstanding').gt('outstanding', 0)
    if (error) throw new Error(error.message)
    invoices = data as ReminderInput['invoices']
  }
  if (role === 'accounts') return remindersFor({ placements: [], exits: [], cases: [], kyc: [], invoices, responses: [] }, today())
  const approvals = role !== 'recruiter'
  const defaults = await db.from('app_defaults').select('follow_up_days').single()
  if (defaults.error) throw new Error(defaults.error.message)
  const [placements, exits, cases, kyc] = await Promise.all([
    db.from('placements').select('id, employee_name, status, joining_date, end_date, follow_ups(day, outcome, risk, at, next_date)')
      .in('status', approvals ? ['live', 'pending_approval'] : ['live']).returns<ReminderInput['placements']>(),
    approvals ? db.from('placement_exits').select('id, placement_id, last_working_date').eq('status', 'pending') : null,
    db.from('replacement_cases').select('id, code, deadline').eq('status', 'open'),
    role === 'super_admin' || role === 'hr_manager'
      ? db.from('kyc_documents').select('id, candidate_id, created_at').in('status', ['pending', 'submitted', 'under_verification']) : null,
  ])
  for (const r of [placements, exits, cases, kyc]) if (r?.error) throw new Error(r.error.message)
  const answers = await db.from('client_responses').select('placement_id, at, placements!inner(employee_name)').is('handled_at', null)
    .returns<{ placement_id: string; at: string; placements: { employee_name: string } }[]>()
  if (answers.error) throw new Error(answers.error.message)
  return remindersFor({
    invoices,
    callDays: defaults.data.follow_up_days,
    responses: answers.data!.map((a) => ({ placement_id: a.placement_id, day: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(a.at)), name: a.placements.employee_name })),
    placements: placements.data!,
    exits: exits?.data ?? [],
    cases: cases.data!,
    kyc: (kyc?.data ?? []).map((k) => ({ id: k.id, candidate_id: k.candidate_id, created: k.created_at.slice(0, 10) })),
  }, today())
}
