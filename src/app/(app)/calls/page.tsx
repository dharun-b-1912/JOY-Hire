import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { assignLeads } from './actions'
import { rounds, statuses, when } from './labels'

type Row = {
  id: string; full_name: string; mobile: string; job_role: string | null; location: string | null; language: string | null
  round: number; status: string; next_call_at: string | null; profiles: { full_name: string } | null
}

const tabs = { due: 'Due now', new: 'New', unassigned: 'Unassigned', all: 'Everyone' }

export default async function CallQueuePage({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const lead = me.role === 'super_admin' || me.role === 'hr_manager'
  const params = await searchParams
  const q = (params.q ?? '').replace(/[^\p{L}\p{M}\p{N} ]/gu, '').trim()
  const show = params.show && (params.show in tabs || params.show in statuses) ? params.show : 'all'
  const db = await createClient()
  const now = new Date().toISOString()
  let query = db.from('call_leads')
    .select('id, full_name, mobile, job_role, location, language, round, status, next_call_at, profiles!call_leads_recruiter_id_fkey(full_name)', { count: 'exact' })
    .order('next_call_at', { nullsFirst: false }).order('created_at', { ascending: false }).limit(200)
  if (show === 'due') query = query.lte('next_call_at', now)
  else if (show === 'unassigned') query = query.is('recruiter_id', null)
  else if (show !== 'all') query = query.eq('status', show)
  if (q) query = query.or(['full_name', 'mobile', 'job_role', 'location'].map((c) => `${c}.ilike.%${q}%`).join(','))
  const [{ data, error, count }, recruiters] = await Promise.all([
    query.returns<Row[]>(),
    lead ? db.from('profiles').select('id, full_name').eq('role', 'recruiter').eq('is_active', true).order('full_name') : null,
  ])
  if (error) throw new Error(error.message)
  if (recruiters?.error) throw new Error(recruiters.error.message)
  const list = (
    <ul className="space-y-2">
      {data.map((r) => (
        <li key={r.id} className={`${card} flex items-start gap-3 !p-3`}>
          {lead && <input type="checkbox" name="lead" value={r.id} aria-label={`Select ${r.full_name}`} className="mt-1 size-5 accent-emerald-700" />}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <Link className="font-medium underline" href={`/calls/${r.id}`}>{r.full_name}</Link>
              <a className="text-sm text-primary" href={`tel:+91${r.mobile}`}>{r.mobile}</a>
            </div>
            <p className="text-sm">
              {statuses[r.status]} <span className="text-muted-foreground">· {rounds[r.round - 1]}</span>
              {r.next_call_at && (Date.parse(r.next_call_at) <= Date.parse(now)
                ? <span className="text-destructive"> · call now (was {when(r.next_call_at)})</span>
                : <span className="text-muted-foreground"> · next call {when(r.next_call_at)}</span>)}
            </p>
            <p className="text-xs text-muted-foreground">{[r.job_role, r.location, r.language, r.profiles ? `With ${r.profiles.full_name}` : null].filter(Boolean).join(' · ')}</p>
          </div>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Call queue</h1>
        {me.role !== 'management' && (
          <Link href="/calls/import" className="flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Import from Excel</Link>
        )}
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Show">
        {Object.entries(tabs).filter(([k]) => k !== 'unassigned' || me.role !== 'recruiter').map(([k, t]) => (
          <Link key={k} href={`/calls?show=${k}`} aria-current={k === show ? 'page' : undefined}
            className={`flex min-h-11 items-center rounded-lg border px-3 text-sm ${k === show ? 'bg-emerald-50 font-medium' : ''}`}>{t}</Link>
        ))}
      </nav>
      <form key={show + q} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input className={`${input} !mt-0`} name="q" defaultValue={q} placeholder="Name, phone, job or place" aria-label="Search" />
        <select className={`${input} !mt-0`} name="show" defaultValue={show} aria-label="Call status">
          {Object.entries({ ...statuses, ...tabs }).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="h-11 rounded-lg border px-4 text-sm font-medium">Search</button>
      </form>
      {data.length === 0 && <p className="text-sm text-muted-foreground">{show === 'all' && !q ? (me.role === 'recruiter' ? 'Nobody is assigned to you yet. Import a list, or ask HR to assign you some.' : 'Nobody to call yet. Start with Import from Excel.') : 'Nobody matches.'}</p>}
      {(count ?? 0) > data.length && <p className="text-xs text-muted-foreground">Showing the first {data.length} of {count}. Search to narrow the list.</p>}
      {lead && data.length > 0 ? (
        <ActionForm action={assignLeads} submit="Assign ticked people" variant="outline" className="space-y-3">
          {list}
          <label className={label}>Assign to
            <select className={input} name="recruiter_id" defaultValue="">
              <option value="">Choose a recruiter</option>
              {recruiters?.data?.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
              <option value="nobody">Nobody (take them back)</option>
            </select>
          </label>
        </ActionForm>
      ) : list}
    </div>
  )
}
