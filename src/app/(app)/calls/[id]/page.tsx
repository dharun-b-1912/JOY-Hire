import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { eraseLead } from '../../candidates/erase'
import { EraseForm } from '../../candidates/erase-form'
import { reopenLead, saveCall } from '../actions'
import { modes, outcomes, rounds, statuses, toLocal, verdicts, when } from '../labels'

type Call = {
  id: string; recruiter_id: string; round: number; mode: string; outcome: string | null; duration_min: number | null; remarks: string | null
  follow_up_at: string | null; recording_url: string | null; recording_permission: boolean; created_at: string; submitted_at: string | null
  verdict: string | null; feedback: string | null
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const { id } = await params
  const db = await createClient()
  const { data: l } = await db.from('call_leads').select('*').eq('id', id).maybeSingle()
  if (!l) notFound()
  const { data: calls, error } = await db.from('calls')
    .select('id, recruiter_id, round, mode, outcome, duration_min, remarks, follow_up_at, recording_url, recording_permission, created_at, submitted_at, verdict, feedback')
    .eq('lead_id', id).order('created_at', { ascending: false }).returns<Call[]>()
  if (error) throw new Error(error.message)
  const draft = calls.find((c) => !c.submitted_at && c.recruiter_id === me.id) ?? null
  const details = [l.job_role, l.location, l.language, l.source].filter(Boolean).join(' · ')
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link href="/calls" className="text-sm text-primary underline">Call queue</Link>
        <h1 className="mt-1 text-2xl font-semibold">{l.full_name}</h1>
        <p className="text-sm"><a className="text-primary" href={`tel:+91${l.mobile}`}>{l.mobile}</a> · {statuses[l.status]} · {rounds[l.round - 1]}</p>
        {details && <p className="text-sm text-muted-foreground">{details}</p>}
      </div>
      {l.status === 'do_not_contact' ? (
        <div className={`${card} space-y-3`}>
          <p className="text-sm">This person asked not to be contacted, so new calls are blocked.</p>
          {(me.role === 'super_admin' || me.role === 'hr_manager') && (
            <ActionForm action={reopenLead.bind(null, id)} submit="Allow calls again" variant="outline">{null}</ActionForm>
          )}
        </div>
      ) : me.role !== 'management' && (
        <ActionForm key={draft?.id ?? `new-${calls.length}`} action={saveCall.bind(null, id, draft?.id ?? null)} submit="Save call" className={`${card} space-y-3`}>
          <h2 className="font-semibold">{draft ? 'Finish your draft' : 'Log a call'}</h2>
          <label className={label}>What happened?
            <select className={input} name="outcome" defaultValue={draft?.outcome ?? ''}>
              <option value="">Choose…</option>
              {Object.entries(outcomes).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label className={label}>What did they say?
            <textarea className={`${input} !h-24 py-2`} name="remarks" maxLength={5000} defaultValue={draft?.remarks ?? ''} />
          </label>
          <label className={label}>Next call (needed for Call back later and Interview scheduled)
            <input className={input} type="datetime-local" name="follow_up" defaultValue={toLocal(draft?.follow_up_at ?? null)} />
          </label>
          <label className={label}>Which call is this?
            <select className={input} name="round" defaultValue={draft?.round ?? l.round}>
              {rounds.map((r, i) => <option key={r} value={i + 1}>{r}</option>)}
            </select>
          </label>
          <details>
            <summary className="min-h-11 cursor-pointer content-center text-sm text-primary">Minutes, call type, recording</summary>
            <div className="space-y-3">
              <label className={label}>Minutes<input className={input} type="number" name="duration" min={0} max={600} defaultValue={draft?.duration_min ?? ''} /></label>
              <label className={label}>Call type
                <select className={input} name="mode" defaultValue={draft?.mode ?? 'phone'}>
                  {Object.entries(modes).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </label>
              <label className={label}>Recording link<input className={input} type="url" name="recording_url" placeholder="https://" defaultValue={draft?.recording_url ?? ''} /></label>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" name="permission" defaultChecked={draft?.recording_permission} className="size-5 accent-emerald-700" />
                They agreed to the call being recorded
              </label>
            </div>
          </details>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" name="draft" className="size-5 accent-emerald-700" />
            Save as a draft (don&apos;t send for audit yet)
          </label>
        </ActionForm>
      )}
      {me.role !== 'management' && <Link className="block text-sm text-primary underline" href={`/candidates/new?lead=${id}`}>Register as a candidate</Link>}
      {me.role === 'super_admin' && (
        <EraseForm action={eraseLead.bind(null, id)} ask="Type their mobile number to confirm" note="Removes this person and their call notes from the call queue." />
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Calls so far</h2>
        {calls.length === 0 && <p className="text-sm text-muted-foreground">No calls yet.</p>}
        {calls.map((c) => (
          <div key={c.id} className={`${card} space-y-1 text-sm`}>
            <p className="font-medium">{c.submitted_at ? outcomes[c.outcome!] : 'Draft'} <span className="font-normal text-muted-foreground">· {when(c.submitted_at ?? c.created_at)} · {rounds[c.round - 1]}{c.duration_min !== null && ` · ${c.duration_min} min`}</span></p>
            {c.remarks && <p className="whitespace-pre-wrap">{c.remarks}</p>}
            {c.recording_url && <a className="text-primary underline" href={c.recording_url} target="_blank" rel="noopener noreferrer">Recording</a>}
            {c.verdict && <p className="text-muted-foreground">Audit: {verdicts[c.verdict]}. {c.feedback}</p>}
          </div>
        ))}
      </section>
    </div>
  )
}
