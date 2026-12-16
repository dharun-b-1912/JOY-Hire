import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { sendResponse } from '../actions'
import { answerLabels, portalStatus, type PortalPlacement } from '../labels'

type Sent = { id: string; placement_id: string; kind: string; event_date: string | null; remarks: string | null; handled: boolean }

export default async function PortalConfirmationsPage() {
  await requireRole('client_hr')
  const db = await createClient()
  const [placements, responses] = await Promise.all([db.rpc('portal_placements'), db.rpc('portal_responses')])
  for (const r of [placements, responses]) if (r.error) throw new Error(r.error.message)
  const rows = placements.data as PortalPlacement[]
  const sent = responses.data as Sent[]
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Pending confirmations</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tell JOY how each person is getting on. JOY’s team checks every answer before anything changes.</p>
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">There is nobody to answer about yet.</p>}
      {rows.map((p) => {
        const mine = sent.filter((s) => s.placement_id === p.id)
        return (
          <section key={p.id} className={`${card} space-y-3 text-sm`}>
            <h2 className="flex flex-wrap justify-between gap-2 text-base font-semibold">{p.employee_name}<span className="text-sm font-normal text-muted-foreground">{portalStatus[p.status] ?? p.status}</span></h2>
            <p className="text-muted-foreground">{p.designation} · joined {p.joining_date} · guarantee ends {p.end_date}</p>
            {mine.length > 0 && (
              <ul className="space-y-1">
                {mine.map((s) => <li key={s.id}>You said: {answerLabels[s.kind]}{s.event_date ? ` (${s.event_date})` : ''} · {s.handled ? 'JOY has dealt with this' : 'waiting for JOY'}</li>)}
              </ul>
            )}
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-primary">Send an answer</summary>
              <ActionForm key={mine.length} action={sendResponse.bind(null, p.id)} submit="Send to JOY" className="space-y-3 pt-2">
                <label className={label}>Answer
                  <select className={input} name="kind" defaultValue="" required>
                    <option value="" disabled>Choose an answer</option>
                    {Object.entries(answerLabels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className={label}>Date it happened (needed for joined, left and completed)<input className={input} type="date" name="event_date" max={today()} /></label>
                <label className={label}>Anything JOY should know (optional)<input className={input} name="remarks" maxLength={1000} /></label>
              </ActionForm>
            </details>
          </section>
        )
      })}
    </div>
  )
}
