import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { auditCall } from '../actions'
import { checks, modes, outcomes, verdicts, when } from '../labels'

type Row = {
  id: string; recruiter_id: string; outcome: string; mode: string; duration_min: number | null; remarks: string; submitted_at: string
  recording_url: string | null; recording_permission: boolean; verdict: string | null; checks: string[]; feedback: string | null
  call_leads: { full_name: string } | null; recruiter: { full_name: string } | null
}

export default async function AuditQueuePage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'auditor')
  const done = (await searchParams).show === 'audited'
  const db = await createClient()
  const { data, error, count } = await db.from('calls')
    .select('id, recruiter_id, outcome, mode, duration_min, remarks, submitted_at, recording_url, recording_permission, verdict, checks, feedback, call_leads(full_name), recruiter:profiles!calls_recruiter_id_fkey(full_name)', { count: 'exact' })
    .not('submitted_at', 'is', null)
    .filter('verdict', done ? 'not.is' : 'is', null)
    .order(done ? 'audited_at' : 'submitted_at', { ascending: !done })
    .limit(100).returns<Row[]>()
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Audit queue</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Show">
        {[['', 'Waiting'], ['audited', 'Audited']].map(([k, t]) => (
          <Link key={t} href={k ? `/calls/audit?show=${k}` : '/calls/audit'} aria-current={(k === 'audited') === done ? 'page' : undefined}
            className={`flex min-h-11 items-center rounded-lg border px-3 text-sm ${(k === 'audited') === done ? 'bg-emerald-50 font-medium' : ''}`}>{t}</Link>
        ))}
      </nav>
      {data.length === 0 && <p className="text-sm text-muted-foreground">{done ? 'No calls have been audited yet.' : 'No calls are waiting for audit.'}</p>}
      {(count ?? 0) > data.length && <p className="text-xs text-muted-foreground">Showing {data.length} of {count}.</p>}
      {data.map((c) => (
        <div key={c.id} className={`${card} space-y-2 text-sm`}>
          <p className="font-medium">{c.call_leads?.full_name} · {outcomes[c.outcome]}</p>
          <p className="text-xs text-muted-foreground">{[c.recruiter?.full_name, when(c.submitted_at), modes[c.mode], c.duration_min !== null ? `${c.duration_min} min` : null].filter(Boolean).join(' · ')}</p>
          <p className="whitespace-pre-wrap">{c.remarks}</p>
          {c.recording_url && (
            <p><a className="text-primary underline" href={c.recording_url} target="_blank" rel="noopener noreferrer">Recording</a>{!c.recording_permission && <span className="text-destructive"> · permission to record was not confirmed</span>}</p>
          )}
          {c.verdict ? (
            <p className="rounded-lg bg-emerald-50 p-3">{verdicts[c.verdict]}, {c.checks.length} of 5 checks. {c.feedback}</p>
          ) : me.role === 'management' ? null : c.recruiter_id === me.id ? (
            <p className="text-muted-foreground">This is your own call, so someone else has to audit it.</p>
          ) : (
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-primary">Audit this call</summary>
              <ActionForm action={auditCall.bind(null, c.id)} submit="Save audit" className="space-y-3 pt-1">
                <fieldset>
                  <legend className="font-medium">Tick what the recruiter did well</legend>
                  {Object.entries(checks).map(([k, t]) => (
                    <label key={k} className="flex min-h-11 items-center gap-3"><input type="checkbox" name="check" value={k} className="size-5 accent-emerald-700" />{t}</label>
                  ))}
                </fieldset>
                <label className={label}>Decision
                  <select className={input} name="verdict" defaultValue="">
                    <option value="">Choose…</option>
                    {Object.entries(verdicts).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
                <label className={label}>Feedback for the recruiter
                  <textarea className={`${input} !h-24 py-2`} name="feedback" maxLength={5000} />
                </label>
              </ActionForm>
            </details>
          )}
        </div>
      ))}
    </div>
  )
}
