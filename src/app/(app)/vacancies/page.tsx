import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, input } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { priorities, statuses } from './labels'
import { vacancyOptions } from './options'

type Row = { id: string; code: string; department: string; designation: string; headcount: number; status: string; priority: string; clients: { name: string } | null }

export default async function VacanciesPage({ searchParams }: { searchParams: Promise<{ status?: string; recruiter?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { status, recruiter } = await searchParams
  const db = await createClient()
  let query = db.from('vacancies').select('id, code, department, designation, headcount, status, priority, clients(name)').order('created_at', { ascending: false })
  if (status && status in statuses) query = query.eq('status', status)
  if (recruiter) query = query.eq('recruiter_id', recruiter)
  const [{ data, error }, options] = await Promise.all([query.returns<Row[]>(), vacancyOptions()])
  if (error) throw new Error(error.message)
  const recruiters = options.recruiters.filter((r) => r.is_active || r.id === recruiter)

  const groups = new Map<string, Map<string, Row[]>>()
  for (const v of data) {
    const client = v.clients?.name ?? 'Unknown client'
    const departments = groups.get(client) ?? new Map<string, Row[]>()
    departments.set(v.department, [...(departments.get(v.department) ?? []), v])
    groups.set(client, departments)
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Vacancies</h1>
        {['super_admin', 'hr_manager'].includes(me.role) && (
          <Link href="/vacancies/new" className="flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Add vacancy</Link>
        )}
      </div>
      <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <select className={input} name="status" defaultValue={status ?? ''} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(statuses).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {recruiters.length > 0 && (
          <select className={input} name="recruiter" defaultValue={recruiter ?? ''} aria-label="Recruiter">
            <option value="">All recruiters</option>
            {recruiters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <button className="h-11 rounded-lg border px-4 text-sm font-medium">Filter</button>
      </form>
      {data.length === 0 && <p className="text-sm text-muted-foreground">{me.role === 'recruiter' ? 'No vacancies are assigned to you yet.' : 'No vacancies found.'}</p>}
      {[...groups].map(([client, departments]) => (
        <section key={client} className="space-y-3">
          <h2 className="font-semibold">{client}</h2>
          {[...departments].map(([department, rows]) => (
            <div key={department} className={`${card} space-y-2`}>
              <p className="text-sm font-medium text-primary">{department} <span className="font-normal text-muted-foreground">· {rows.reduce((n, v) => n + v.headcount, 0)} positions</span></p>
              {rows.map((v) => (
                <Link key={v.id} href={`/vacancies/${v.id}`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 text-sm hover:bg-emerald-50">
                  <span>{v.designation} <span className="text-muted-foreground">· {v.code} · {v.headcount}</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{statuses[v.status]}{v.priority !== 'normal' ? ` · ${priorities[v.priority]}` : ''}</span>
                </Link>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
