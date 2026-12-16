import { ActionForm } from '@/components/action-form'
import { card, input, label, today } from '@/lib/form'
import type { AppRole } from '@/lib/roles'
import { decideExit, submitExit } from '../actions'

export type Exit = { id: string; last_working_date: string; reason: string; status: string; decision_remarks: string | null }

export function ExitSection({ placement, exits, role }: {
  placement: { id: string; status: string; joining_date: string; end_date: string | null; replacement_case_id: string | null }
  exits: Exit[]
  role: AppRole
}) {
  if (placement.status !== 'live' && placement.status !== 'completed') return null
  const open = exits.find((e) => e.status === 'pending')
  const approver = role === 'super_admin' || role === 'hr_manager'
  if (open) {
    const early = placement.status === 'live' && open.last_working_date < placement.end_date!
    const lastDay = placement.status === 'live' && open.last_working_date === placement.end_date
    return (
      <section className="space-y-4">
        <h2 className="font-semibold">Exit waiting for approval</h2>
        <p className="text-sm">Last working day {open.last_working_date}. Reason: {open.reason}</p>
        {approver ? (
          <>
            <ActionForm key={open.id} action={decideExit.bind(null, placement.id, open.id, true)} submit="Approve exit" className={`${card} space-y-3`}>
              {early && <p className="text-sm">This is before the retention period ends on {placement.end_date}. {placement.replacement_case_id ? 'This is a free replacement: approving reverses nothing, and the replacement case opens again.' : 'Approving reverses the full fee.'}</p>}
              {placement.status === 'completed' && <p className="text-sm">The guarantee is already completed. Approving records the last day and reverses nothing.</p>}
              {lastDay && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">This is the last day of the retention period. Does the client confirm the person completed that day?</legend>
                  <label className="flex min-h-11 items-center gap-3 text-sm"><input type="radio" name="completed" value="yes" required />{placement.replacement_case_id ? 'Yes, the replacement is complete' : 'Yes, secure the fee'}</label>
                  <label className="flex min-h-11 items-center gap-3 text-sm"><input type="radio" name="completed" value="no" required />{placement.replacement_case_id ? 'No, a replacement is owed again' : 'No, reverse the fee'}</label>
                  <label className={label}>If yes, attach the client’s email or letter<input className={`${input} py-2`} name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" /></label>
                </fieldset>
              )}
              <label className={label}>Note (optional)<input className={input} name="remarks" /></label>
            </ActionForm>
            <ActionForm action={decideExit.bind(null, placement.id, open.id, false)} submit="Reject exit" variant="outline" className={`${card} space-y-3`}>
              <label className={label}>Why is it being rejected?<input className={input} name="remarks" required /></label>
            </ActionForm>
          </>
        ) : <p className="text-sm text-muted-foreground">An HR Manager needs to approve this.</p>}
      </section>
    )
  }
  if (exits.some((e) => e.status === 'approved') || !['super_admin', 'hr_manager', 'recruiter'].includes(role)) return null
  return (
    <details className={card}>
      <summary className="min-h-8 cursor-pointer font-medium">Record that this person left</summary>
      <ActionForm action={submitExit.bind(null, placement.id)} submit="Send for approval" className="mt-4 space-y-3">
        <label className={label}>Last working day<input className={input} name="last_day" type="date" min={placement.joining_date} max={today()} required /></label>
        <label className={label}>Reason<input className={input} name="reason" required /></label>
      </ActionForm>
    </details>
  )
}
