import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { retentionState } from '@/lib/retention'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { confirmCompletion, decideJoining } from '../actions'
import { channels, issues, outcomes, risks } from '../../follow-ups/labels'
import { statusLabels } from '../labels'
import { markResponseHandled } from '../../portal/actions'
import { answerLabels } from '../../portal/labels'
import { CorrectionForm } from './correction-form'
import { ExitSection, type Exit } from './exit-section'

type Placement = {
  id: string; code: string; employee_name: string; employee_code: string | null; status: string
  joining_date: string; end_date: string | null; retention_days: number | null; last_working_date: string | null
  decision_remarks: string | null; replacement_case_id: string | null
  clients: { name: string } | null
  vacancies: { code: string; designation: string; department: string } | null
}
type Fees = { annual_ctc: number; fee_percent: number | null; fee: number | null; agreement_version: number | null }

export default async function PlacementPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { id } = await params
  const db = await createClient()
  const [placement, fees, evidence, exits, followUps, answers] = await Promise.all([
    db.from('placements').select('*, clients(name), vacancies(code, designation, department)').eq('id', id).maybeSingle<Placement>(),
    db.from('placement_fees').select('annual_ctc, fee_percent, fee, agreement_version').eq('placement_id', id).maybeSingle<Fees>(),
    db.from('placement_evidence').select('id, at').eq('placement_id', id).order('at').returns<{ id: string; at: string }[]>(),
    db.from('placement_exits').select('id, last_working_date, reason, status, decision_remarks').eq('placement_id', id).returns<Exit[]>(),
    db.from('follow_ups').select('id, day, channel, outcome, risk, remarks, at, issues, next_date').eq('placement_id', id).order('at', { ascending: false }).returns<{ id: string; day: number; channel: string; outcome: string; risk: string; remarks: string | null; at: string; issues: string[]; next_date: string | null }[]>(),
    db.from('client_responses').select('id, kind, event_date, remarks, at, handled_at').eq('placement_id', id).order('at', { ascending: false }).returns<{ id: string; kind: string; event_date: string | null; remarks: string | null; at: string; handled_at: string | null }[]>(),
  ])
  if (exits.error) throw new Error(exits.error.message)
  if (answers.error) throw new Error(answers.error.message)
  const p = placement.data
  if (!p) notFound()
  if (fees.error) throw new Error(fees.error.message)
  const f = fees.data
  const state = p.status === 'live' ? retentionState(p, today()) : null
  const approver = me.role === 'super_admin' || me.role === 'hr_manager'
  const rows: [string, string | null][] = [
    ['Status', statusLabels[p.status]],
    ['Client', p.clients?.name ?? null],
    ['Vacancy', p.vacancies ? `${p.vacancies.designation}, ${p.vacancies.department} (${p.vacancies.code})` : null],
    ['Employee code', p.employee_code],
    ['Joining date (Day 1)', p.joining_date],
    ['Retention period', p.retention_days ? `${p.retention_days} days, ending ${p.end_date}` : null],
    ['Today', state && state.label !== 'confirmation_pending' ? `Day ${state.day}, ${state.remaining} days left` : null],
    ['Last working day', p.last_working_date],
    ['Annual CTC', f ? inr(f.annual_ctc) : null],
    ['Consulting fee', f?.fee != null ? `${inr(f.fee)} at ${f.fee_percent}% (terms v${f.agreement_version})` : null],
    [p.status === 'rejected' ? 'Why it was rejected' : 'Note', p.decision_remarks],
  ]
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link className="text-sm text-primary underline" href="/placements">All placements</Link>
        <h1 className="mt-2 text-2xl font-semibold">{p.employee_name}</h1>
        <p className="text-sm text-muted-foreground">{p.code}</p>
        {p.replacement_case_id && <p className="mt-1 text-sm">Free replacement. <Link className="text-primary underline" href={`/replacements/${p.replacement_case_id}`}>See the replacement case</Link></p>}
      </div>
      <dl className={`${card} space-y-2 text-sm`}>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>
        ))}
      </dl>
      {p.status === 'pending_approval' && (approver ? (
        <section className="space-y-4">
          <ActionForm action={decideJoining.bind(null, p.id, true)} submit="Approve joining" className={`${card} space-y-3`}>
            <p className="text-sm">{p.replacement_case_id ? 'This is a free replacement. Approving starts its guarantee period and charges nothing.' : 'Approving locks in the client’s fee % and retention period as they stand on the joining date, and records the fee as under guarantee.'}</p>
            <label className={label}>Note (optional)<input className={input} name="remarks" /></label>
          </ActionForm>
          <ActionForm action={decideJoining.bind(null, p.id, false)} submit="Reject" variant="outline" className={`${card} space-y-3`}>
            <label className={label}>Why is it being rejected?<input className={input} name="remarks" required /></label>
          </ActionForm>
        </section>
      ) : <p className="text-sm text-muted-foreground">An HR Manager needs to approve this joining.</p>)}
      {(evidence.data ?? []).length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Client confirmation</h2>
          {evidence.data!.map((e) => (
            <a key={e.id} className="flex min-h-11 items-center text-sm text-primary underline" href={`/placements/evidence/${e.id}`} target="_blank" rel="noopener">
              File added {new Date(e.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
            </a>
          ))}
        </section>
      )}
      {(followUps.data ?? []).length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Follow-ups</h2>
          <ul className="space-y-2">
            {followUps.data!.map((u) => (
              <li key={u.id} className={`${card} !p-3 text-xs text-muted-foreground`}>
                {new Date(u.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · Day {u.day} · {channels[u.channel]} · {outcomes[u.outcome]} · {risks[u.risk]} risk{u.issues.length ? ` · ${u.issues.map((i) => issues[i]).join(', ')}` : ''}{u.next_date ? ` · call again ${u.next_date}` : ''}{u.remarks ? ` · ${u.remarks}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
      {answers.data.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">What the client said</h2>
          <p className="text-xs text-muted-foreground">An answer changes nothing by itself. Check it, then approve the exit or completion as usual.</p>
          {answers.data.map((a) => (
            <div key={a.id} className={`${card} space-y-2 !p-3 text-sm`}>
              <p>{new Date(a.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · {answerLabels[a.kind]}{a.event_date ? ` · ${a.event_date}` : ''}{a.remarks ? ` · ${a.remarks}` : ''}{a.handled_at ? ' · dealt with' : ''}</p>
              {approver && !a.handled_at && (
                <ActionForm action={markResponseHandled.bind(null, a.id)} submit="Mark as dealt with" variant="outline" className="space-y-2">{null}</ActionForm>
              )}
            </div>
          ))}
        </section>
      )}
      <ExitSection placement={p} exits={exits.data} role={me.role} />
      {me.role === 'super_admin' && p.status === 'live' && f?.fee != null && !exits.data.some((e) => e.status === 'pending') && (
        <CorrectionForm key={`${p.joining_date}-${f.annual_ctc}`} id={p.id} joining={p.joining_date} ctc={f.annual_ctc} percent={f.fee_percent!} fee={f.fee} max={today()} />
      )}
      {state?.label === 'confirmation_pending' && !exits.data.some((e) => e.status === 'pending') && (approver ? (
        <ActionForm action={confirmCompletion.bind(null, p.id)} submit="Confirm completion" className={`${card} space-y-3`}>
          <p className="text-sm">The retention period ended on {p.end_date}. Confirm only if the client says the person completed that day. {p.replacement_case_id ? 'You can then approve the fee recovery from the replacement case.' : 'This secures the fee.'}</p>
          <label className={label}>Client’s email or letter (PDF, JPG or PNG)<input className={`${input} py-2`} name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required /></label>
          <label className={label}>Note (optional)<input className={input} name="remarks" /></label>
        </ActionForm>
      ) : <p className="text-sm text-muted-foreground">The retention period is over. An HR Manager needs to confirm completion with the client.</p>)}
    </div>
  )
}
