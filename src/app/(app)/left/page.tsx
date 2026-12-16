import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, today } from '@/lib/form'
import { retentionState } from '@/lib/retention'
import { createClient } from '@/lib/supabase/server'

type Row = {
  reason: string; last_working_date: string
  placements: { id: string; code: string; employee_name: string; status: string; joining_date: string; end_date: string; clients: { name: string } | null } | null
}

export default async function LeftPage() {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data, error } = await db.from('placement_exits')
    .select('reason, last_working_date, placements(id, code, employee_name, status, joining_date, end_date, clients(name))')
    .eq('status', 'approved').order('last_working_date', { ascending: false }).returns<Row[]>()
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Left employees</h1>
      {data.length === 0 && <p className="text-sm text-muted-foreground">Nobody has left yet. Exits appear here once they are approved.</p>}
      <ul className="space-y-2">
        {data.map(({ placements: p, reason, last_working_date }) => p && (
          <li key={p.id}>
            <Link className={`${card} block space-y-1 hover:bg-muted/50`} href={`/placements/${p.id}`}>
              <p className="text-sm font-medium">{p.employee_name} <span className="font-normal text-muted-foreground">· {p.clients?.name}</span></p>
              <p className="text-xs text-muted-foreground">
                {p.code} · last day {last_working_date} · {p.status === 'completed' ? 'completed the guarantee' : `left early, on day ${retentionState({ ...p, last_working_date }, today()).day}`}
              </p>
              <p className="text-xs text-muted-foreground">{reason}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
