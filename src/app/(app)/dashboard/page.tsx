import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { all } from '@/lib/all'
import { requireProfile, requireRole } from '@/lib/auth'
import { clientRetention } from '@/lib/dashboards'
import { card, input, label, today } from '@/lib/form'
import { inr } from '@/lib/money'
import { statusLabels } from '../placements/labels'
import { loadReminders } from '../notifications/load'
import { createClient } from '@/lib/supabase/server'

type Counts = { pending: number; live: number; completed: number; left_early: number; open_vacancies: number; open_replacements: number; overdue_replacements: number }
type Totals = { gross: number; under_guarantee: number; secured: number; reversed: number; recovered: number; net: number }
type Ending = { id: string; employee_name: string; end_date: string; clients: { name: string } | null }
type Placed = Ending & { client_id: string; status: string; joining_date: string; attempt: number; follow_ups: { risk: string; at: string }[] }

const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Partial<Record<'from' | 'to' | 'client' | 'branch' | 'department' | 'designation' | 'recruiter' | 'status', string>>> }) {
  const { role } = await requireProfile()
  if (role === 'client_hr') redirect('/portal/placements')
  if (role === 'auditor') redirect('/calls/audit')
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const q = await searchParams
  const from = date(q.from), to = date(q.to)
  const uuid = (v?: string) => (/^[0-9a-f-]{36}$/i.test(v ?? '') ? v! : null)
  const client = uuid(q.client), branch = uuid(q.branch), recruiter = uuid(q.recruiter)
  const department = q.department || null, designation = q.designation || null
  const status = q.status && q.status in statusLabels ? q.status : null
  // Placement rows are narrowed through their vacancy; !inner drops the ones that do not match.
  const byVacancy = [['vacancies.branch_id', branch], ['vacancies.department', department], ['vacancies.designation', designation]].filter((f): f is [string, string] => !!f[1])
  const join = byVacancy.length ? ', vacancies!inner(id)' : ''
  const money = ['super_admin', 'management', 'accounts'].includes(me.role)
  const now = today()
  const in30 = new Date(Date.parse(now) + 30 * 86_400_000).toISOString().slice(0, 10)
  const db = await createClient()
  let endingQuery = db.from('placements').select(`id, employee_name, end_date, clients(name)${join}`)
    .eq('status', 'live').gte('end_date', now).lte('end_date', in30).order('end_date')
  if (client) endingQuery = endingQuery.eq('client_id', client)
  if (from) endingQuery = endingQuery.gte('joining_date', from)
  if (to) endingQuery = endingQuery.lte('joining_date', to)
  if (recruiter) endingQuery = endingQuery.eq('recruiter_id', recruiter)
  if (status) endingQuery = endingQuery.eq('status', status)
  for (const [column, value] of byVacancy) endingQuery = endingQuery.eq(column, value)
  const placedRows = all<Placed>((a, b) => {
    let p = db.from('placements').select(`id, employee_name, client_id, status, joining_date, end_date, attempt, clients(name), follow_ups(risk, at)${join}`)
      .in('status', ['live', 'completed', 'left_early'])
    if (client) p = p.eq('client_id', client)
    if (from) p = p.gte('joining_date', from)
    if (to) p = p.lte('joining_date', to)
    if (recruiter) p = p.eq('recruiter_id', recruiter)
    if (status) p = p.eq('status', status)
    for (const [column, value] of byVacancy) p = p.eq(column, value)
    return p.order('joining_date', { ascending: false }).order('id').range(a, b)
  })
  const filters = { p_from: from, p_to: to, p_client: client, p_branch: branch, p_department: department, p_designation: designation, p_recruiter: recruiter, p_status: status }
  const [counts, totals, ending, clients, reminders, placed, branches, roles, recruiters] = await Promise.all([
    db.rpc('dashboard_summary', filters).single<Counts>(),
    money ? db.rpc('revenue_summary', filters).single<Totals>() : null,
    endingQuery.returns<Ending[]>(),
    db.from('clients').select('id, name').order('name'),
    loadReminders(me.role),
    placedRows,
    db.from('client_branches').select('id, name, clients(name)').order('name').returns<{ id: string; name: string; clients: { name: string } | null }[]>(),
    db.from('vacancies').select('department, designation'),
    db.from('profiles').select('id, full_name').eq('role', 'recruiter').order('full_name'),
  ])
  for (const r of [counts, totals, ending, clients, branches, roles, recruiters]) if (r?.error) throw new Error(r.error.message)
  const c = counts.data!
  const replacements = me.role === 'accounts' ? '/placements' : '/replacements'
  const tiles: [string, number, string][] = [
    ['Waiting for approval', c.pending, '/placements'],
    ['Working, under guarantee', c.live, '/placements'],
    ['Completed guarantee', c.completed, '/placements'],
    ['Left early', c.left_early, me.role === 'accounts' ? '/placements' : '/left'],
    ['Open vacancies', c.open_vacancies, '/vacancies'],
    ['Replacements owed', c.open_replacements, replacements],
    ['Replacements overdue', c.overdue_replacements, replacements],
  ]
  const t = totals?.data
  const live = placed.filter((p) => p.status === 'live')
  const ago30 = new Date(Date.parse(now) - 30 * 86_400_000).toISOString().slice(0, 10)
  // The latest follow-up says how the person is now; an earlier worry may have been settled.
  const risk = (p: Placed) => p.follow_ups.reduce<Placed['follow_ups'][number] | null>((a, f) => (!a || f.at > a.at ? f : a), null)?.risk
  const lists: [string, Placed[], (p: Placed) => string][] = [
    ['Waiting for the client’s confirmation', live.filter((p) => p.end_date < now), (p) => `ended ${p.end_date}`],
    ...(me.role === 'accounts' ? [] : [['At high risk of leaving', live.filter((p) => ['high', 'critical'].includes(risk(p) ?? '')), (p: Placed) => `${risk(p)} risk`] as [string, Placed[], (p: Placed) => string]]),
    ['Joined in the last 30 days', placed.filter((p) => p.joining_date >= ago30), (p) => `joined ${p.joining_date}`],
  ]
  const retention = clientRetention(placed)
  const unique = (values: string[]) => [...new Set(values)].sort()
  const choices: [string, string, string | null, [string, string][]][] = [
    ['client', 'Client', client, clients.data!.map((x) => [x.id, x.name])],
    ['branch', 'Branch', branch, branches.data!.map((x) => [x.id, `${x.clients?.name} · ${x.name}`])],
    ['department', 'Department', department, unique(roles.data!.map((x) => x.department)).map((x) => [x, x])],
    ['designation', 'Designation', designation, unique(roles.data!.map((x) => x.designation)).map((x) => [x, x])],
    // A recruiter only ever sees their own figures, so the list is for managers.
    ...(recruiters.data!.length && me.role !== 'recruiter' ? [['recruiter', 'Recruiter', recruiter, recruiters.data!.map((x) => [x.id, x.full_name])] as [string, string, string | null, [string, string][]]] : []),
    ['status', 'Placement status', status, Object.entries(statusLabels)],
  ]
  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      {reminders.length > 0 && (
        <Link href="/notifications" className={`${card} flex min-h-11 items-center justify-between !p-3 text-sm hover:bg-muted/50`}>
          <span className="font-medium">{reminders.length === 1 ? '1 thing needs' : `${reminders.length} things need`} your attention</span>
          <span className="text-primary underline">See them</span>
        </Link>
      )}
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <label className={label}>Joined from<input className={input} type="date" name="from" defaultValue={from ?? ''} /></label>
        <label className={label}>Joined to<input className={input} type="date" name="to" defaultValue={to ?? ''} /></label>
        {choices.map(([name, title, value, options]) => (
          <label key={name} className={label}>{title}
            <select className={input} name={name} defaultValue={value ?? ''}>
              <option value="">All</option>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        ))}
        <Button variant="outline" className="h-11">Filter</Button>
      </form>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([k, v, href]) => (
          <Link key={k} href={href} className={`${card} !p-3 hover:bg-muted/50`}>
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p>
          </Link>
        ))}
      </div>
      {t && (
        <section className="space-y-2">
          <h2 className="font-semibold">Consulting fees <span className="text-sm font-normal text-muted-foreground">without GST</span></h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {([['Gross fees', t.gross], ['Under guarantee', t.under_guarantee], ['Secured', t.secured], ['Reversed', t.reversed], ['Recovered', t.recovered], ['Net fees', t.net]] as const).map(([k, v]) => (
              <div key={k} className={`${card} !p-3`}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-1 font-semibold tabular-nums">{inr(v)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {lists.map(([title, rows, note]) => (
        <section key={title} className="space-y-2">
          <h2 className="font-semibold">{title} <span className="font-normal text-muted-foreground">({rows.length})</span></h2>
          {rows.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
          {rows.slice(0, 10).map((p) => (
            <Link key={p.id} className={`${card} flex min-h-11 items-center justify-between gap-3 !p-3 text-sm hover:bg-muted/50`} href={`/placements/${p.id}`}>
              <span className="font-medium">{p.employee_name} <span className="font-normal text-muted-foreground">· {p.clients?.name}</span></span>
              <span className="shrink-0 text-muted-foreground">{note(p)}</span>
            </Link>
          ))}
          {rows.length > 10 && <p className="text-xs text-muted-foreground">Showing 10 of {rows.length}.</p>}
        </section>
      ))}
      {retention.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Retention by client</h2>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground">{['Client', 'Joined', 'Under guarantee', 'Completed', 'Left early', 'Retained'].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="tabular-nums">
                {retention.map((r) => (
                  <tr key={r.name} className="border-t">
                    <th scope="row" className="p-3 text-left font-medium">{r.name}</th>
                    {[r.joinings, r.live, r.completed, r.left_early, r.percent === null ? '—' : `${r.percent}%`].map((v, i) => <td key={i} className="p-3">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Guarantees ending in the next 30 days</h2>
        {ending.data!.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        {ending.data!.map((p) => (
          <Link key={p.id} className={`${card} flex min-h-11 items-center justify-between gap-3 !p-3 text-sm hover:bg-muted/50`} href={`/placements/${p.id}`}>
            <span className="font-medium">{p.employee_name} <span className="font-normal text-muted-foreground">· {p.clients?.name}</span></span>
            <span className="shrink-0 text-muted-foreground">{p.end_date}</span>
          </Link>
        ))}
      </section>
    </div>
  )
}
