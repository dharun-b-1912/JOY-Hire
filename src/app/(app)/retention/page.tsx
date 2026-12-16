import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, today } from '@/lib/form'
import { retentionState } from '@/lib/retention'
import { createClient } from '@/lib/supabase/server'

type Row = { id: string; code: string; employee_name: string; status: string; joining_date: string; end_date: string; clients: { name: string } | null }

const groups = [
  ['confirmation_pending', 'Waiting for the client’s confirmation'],
  ['ending_soon', 'Ending this week'],
  ['live', 'Under guarantee'],
  ['completed', 'Completed'],
] as const

export default async function RetentionPage() {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data, error } = await db.from('placements')
    .select('id, code, employee_name, status, joining_date, end_date, clients(name)')
    .in('status', ['live', 'completed']).order('end_date').returns<Row[]>()
  if (error) throw new Error(error.message)
  const now = today()
  const rows = data.map((p) => ({ ...p, state: retentionState(p, now) }))
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Retention tracker</h1>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">Nobody is being tracked yet. People appear here once their joining is approved.</p>}
      {groups.map(([label, title]) => {
        const group = rows.filter((r) => r.state.label === label)
        if (group.length === 0) return null
        return (
          <section key={label} className="space-y-2">
            <h2 className="font-semibold">{title} <span className="font-normal text-muted-foreground">({group.length})</span></h2>
            {group.map((p) => (
              <Link key={p.id} className={`${card} block space-y-1 hover:bg-muted/50`} href={`/placements/${p.id}`}>
                <p className="text-sm font-medium">{p.employee_name} <span className="font-normal text-muted-foreground">· {p.clients?.name}</span></p>
                <p className="text-xs text-muted-foreground">
                  {p.code} · {p.joining_date} to {p.end_date}
                  {(label === 'live' || label === 'ending_soon') && ` · day ${p.state.day}, ${p.state.remaining} left`}
                </p>
              </Link>
            ))}
          </section>
        )
      })}
    </div>
  )
}
