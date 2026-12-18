import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { nextCall } from '@/lib/follow-ups'
import { createClient } from '@/lib/supabase/server'
import { logFollowUp } from './actions'
import { channels, issues, outcomes, risks } from './labels'

type Row = {
  id: string; employee_name: string; joining_date: string; end_date: string
  clients: { name: string } | null
  candidates: { mobile: string } | null
  follow_ups: { day: number; outcome: string; risk: string; at: string; issues: string[]; next_date: string | null }[]
}

const riskOrder = Object.keys(risks)

export default async function FollowUpsPage() {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data, error } = await db.from('placements')
    .select('id, employee_name, joining_date, end_date, clients(name), candidates(mobile), follow_ups(day, outcome, risk, at, issues, next_date)')
    .eq('status', 'live').order('at', { referencedTable: 'follow_ups' }).returns<Row[]>()
  if (error) throw new Error(error.message)
  const defaults = await db.from('app_defaults').select('follow_up_days').single()
  if (defaults.error) throw new Error(defaults.error.message)
  const callDays: number[] = defaults.data.follow_up_days
  const now = today()
  const week = new Date(Date.parse(now) + 7 * 86_400_000).toISOString().slice(0, 10)
  const rows = data
    .map((p) => ({ ...p, due: nextCall(p, p.follow_ups, now, callDays), last: p.follow_ups.at(-1) }))
    .filter((p) => p.due && p.due.date <= week)
    .sort((a, b) => riskOrder.indexOf(b.last?.risk ?? 'low') - riskOrder.indexOf(a.last?.risk ?? 'low') || a.due!.date.localeCompare(b.due!.date))
  const groups = [
    ['Overdue', rows.filter((p) => p.due!.date < now)],
    ['Due today', rows.filter((p) => p.due!.date === now)],
    ['Next 7 days', rows.filter((p) => p.due!.date > now)],
  ] as const
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Follow-ups</h1>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No calls are due in the next 7 days.</p>}
      {groups.map(([title, group]) => group.length > 0 && (
        <section key={title} className="space-y-2">
          <h2 className="font-semibold">{title} <span className="font-normal text-muted-foreground">({group.length})</span></h2>
          {group.map((p) => (
            <div key={p.id} className={`${card} space-y-2`}>
              <div>
                <p className="text-sm font-medium"><Link className="underline" href={`/placements/${p.id}`}>{p.employee_name}</Link> <span className="font-normal text-muted-foreground">· {p.clients?.name}</span></p>
                <p className="text-xs text-muted-foreground">
                  Day {p.due!.day} call, {p.due!.date}
                  {p.last && ` · last: ${outcomes[p.last.outcome]}, ${risks[p.last.risk].toLowerCase()} risk`}
                  {p.last?.issues.length ? ` · ${p.last.issues.map((i) => issues[i]).join(', ')}` : ''}
                </p>
              </div>
              {p.candidates && (
                <div className="flex gap-4 text-sm">
                  <a className="flex min-h-11 items-center text-primary underline" href={`tel:${p.candidates.mobile}`}>Call {p.candidates.mobile}</a>
                  <a className="flex min-h-11 items-center text-primary underline" href={`https://wa.me/91${p.candidates.mobile}`} target="_blank" rel="noreferrer">WhatsApp</a>
                </div>
              )}
              {me.role !== 'management' && (
                <details>
                  <summary className="min-h-11 cursor-pointer content-center text-sm text-primary">Log this follow-up</summary>
                  <ActionForm key={p.follow_ups.length} action={logFollowUp.bind(null, p.id, p.due!.day)} submit="Save" className="space-y-3 pt-1">
                    <label className={label}>How<select className={input} name="channel">{Object.entries(channels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                    <label className={label}>What happened<select className={input} name="outcome">{Object.entries(outcomes).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                    <label className={label}>Risk of them leaving<select className={input} name="risk" defaultValue={p.last?.risk ?? 'low'}>{Object.entries(risks).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                    <fieldset>
                      <legend className="text-sm font-medium">Problems mentioned (optional)</legend>
                      <div className="flex flex-wrap gap-x-4">
                        {Object.entries(issues).map(([v, l]) => <label key={v} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="issues" value={v} />{l}</label>)}
                      </div>
                    </fieldset>
                    <label className={label}>Call again on (optional)<input className={input} type="date" name="next_date" min={now} /></label>
                    <label className={label}>Note (optional)<input className={input} name="remarks" /></label>
                  </ActionForm>
                </details>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
