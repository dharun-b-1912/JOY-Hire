import Link from 'next/link'
import { all } from '@/lib/all'
import { requireRole } from '@/lib/auth'
import { vacancyFill } from '@/lib/dashboards'
import { card } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { Breakdown } from '../../revenue/charts'
import { priorities } from '../labels'

type Vacancy = { id: string; code: string; status: string; headcount: number; department: string; designation: string; priority: string; recruiter_id: string | null; clients: { name: string } | null }
type Placed = { vacancy_id: string; status: string; last_working_date: string | null }

const rank = ['urgent', 'high', 'normal', 'low']

export default async function VacancyDashboardPage() {
  // Not recruiters: they see only their own placements, so their "filled" counts could be short.
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'accounts')
  const db = await createClient()
  const [vacancies, placed, recruiters] = await Promise.all([
    all<Vacancy>((a, b) => db.from('vacancies').select('id, code, status, headcount, department, designation, priority, recruiter_id, clients(name)').order('id').range(a, b)),
    all<Placed>((a, b) => db.from('placements').select('vacancy_id, status, last_working_date').in('status', ['live', 'completed']).order('id').range(a, b)),
    db.from('profiles').select('id, full_name').eq('role', 'recruiter'),
  ])
  if (recruiters.error) throw new Error(recruiters.error.message)
  const v = vacancyFill(vacancies, placed)
  const names = new Map(recruiters.data.map((r) => [r.id, r.full_name]))
  const urgent = v.open.filter((x) => x.priority === 'urgent' || x.priority === 'high').sort((a, b) => rank.indexOf(a.priority) - rank.indexOf(b.priority))
  const byRecruiter = new Map<string, number>()
  for (const x of v.open) {
    const name = x.recruiter_id ? names.get(x.recruiter_id) ?? 'Someone else' : 'Nobody assigned'
    byRecruiter.set(name, (byRecruiter.get(name) ?? 0) + x.left)
  }
  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Vacancy dashboard</h1>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['Positions', v.positions], ['Filled', v.filled], ['Still to fill', v.toFill], ['Fill rate', v.percent === null ? '—' : `${v.percent}%`]] as const).map(([k, n]) => (
          <div key={k} className={`${card} !p-3`}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <section className="space-y-2">
        <h2 className="font-semibold">Needs attention <span className="text-sm font-normal text-muted-foreground">urgent and high priority, not yet filled</span></h2>
        {urgent.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        {urgent.map((x) => (
          <Link key={x.id} href={`/vacancies/${x.id}`} className={`${card} flex min-h-11 items-center justify-between gap-3 !p-3 text-sm hover:bg-muted/50`}>
            <span className="font-medium">{x.designation} <span className="font-normal text-muted-foreground">· {x.clients?.name} · {x.code}</span></span>
            <span className="shrink-0 text-muted-foreground">{priorities[x.priority]} · {x.left} to fill</span>
          </Link>
        ))}
      </section>
      <Breakdown title="By department" head={['Client · department', 'Positions', 'Filled', 'To fill']}
        rows={v.departments.map((d) => [d.name, String(d.positions), String(d.filled), String(d.toFill)])} />
      {me.role !== 'accounts' && (
        <Breakdown title="Still to fill, by recruiter" head={['Recruiter', 'To fill']}
          rows={[...byRecruiter].sort((a, b) => b[1] - a[1]).map(([name, n]) => [name, String(n)])} />
      )}
    </div>
  )
}
