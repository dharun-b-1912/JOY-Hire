import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { checks, outcomes, verdicts, when } from '../labels'

type Row = {
  id: string; outcome: string | null; remarks: string | null; created_at: string; submitted_at: string | null
  verdict: string | null; checks: string[]; feedback: string | null; call_leads: { id: string; full_name: string } | null
}

const tabs = { draft: 'Drafts', waiting: 'Waiting for audit', audited: 'Audited' }

export default async function MyCallsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const raw = (await searchParams).show
  const show = raw && raw in tabs ? raw : 'waiting'
  const db = await createClient()
  let query = db.from('calls')
    .select('id, outcome, remarks, created_at, submitted_at, verdict, checks, feedback, call_leads(id, full_name)', { count: 'exact' })
    .eq('recruiter_id', me.id).order('created_at', { ascending: false }).limit(200)
  if (show === 'draft') query = query.is('submitted_at', null)
  else if (show === 'waiting') query = query.not('submitted_at', 'is', null).is('verdict', null)
  else query = query.not('verdict', 'is', null)
  const { data, error, count } = await query.returns<Row[]>()
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">My calls</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Show">
        {Object.entries(tabs).map(([k, t]) => (
          <Link key={k} href={`/calls/log?show=${k}`} aria-current={k === show ? 'page' : undefined}
            className={`flex min-h-11 items-center rounded-lg border px-3 text-sm ${k === show ? 'bg-emerald-50 font-medium' : ''}`}>{t}</Link>
        ))}
      </nav>
      {data.length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
      {(count ?? 0) > data.length && <p className="text-xs text-muted-foreground">Showing the latest {data.length} of {count}.</p>}
      {data.map((c) => (
        <div key={c.id} className={`${card} space-y-1 text-sm`}>
          <p className="font-medium">
            {c.call_leads ? <Link className="underline" href={`/calls/${c.call_leads.id}`}>{c.call_leads.full_name}</Link> : 'Now with someone else'}
            <span className="font-normal text-muted-foreground"> · {c.submitted_at ? outcomes[c.outcome!] : 'Draft'} · {when(c.submitted_at ?? c.created_at)}</span>
          </p>
          {c.remarks && <p className="whitespace-pre-wrap">{c.remarks}</p>}
          {c.verdict && (
            <div className="rounded-lg bg-emerald-50 p-3">
              <p className="font-medium">{verdicts[c.verdict]}, {c.checks.length} of 5 checks</p>
              <p>{c.feedback}</p>
              {c.checks.length < 5 && <p className="mt-1 text-xs text-muted-foreground">To improve: {Object.entries(checks).filter(([k]) => !c.checks.includes(k)).map(([, t]) => t).join(', ')}</p>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
