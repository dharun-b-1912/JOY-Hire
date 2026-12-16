import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, today } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { caseLabels } from './labels'

type Row = {
  id: string; code: string; status: string; deadline: string
  clients: { name: string } | null
  vacancies: { designation: string } | null
  placements: { employee_name: string } | null
}

export default async function ReplacementsPage() {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const db = await createClient()
  const { data, error } = await db.from('replacement_cases')
    .select('id, code, status, deadline, clients(name), vacancies(designation), placements!replacement_cases_original_placement_id_fkey(employee_name)')
    .order('deadline').returns<Row[]>()
  if (error) throw new Error(error.message)
  const now = today()
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Replacements</h1>
      {data.length === 0 && <p className="text-sm text-muted-foreground">No replacements are owed. A case opens here when an early exit is approved.</p>}
      {Object.entries(caseLabels).map(([status, title]) => {
        const group = data.filter((c) => c.status === status)
        if (group.length === 0) return null
        return (
          <section key={status} className="space-y-2">
            <h2 className="font-semibold">{title} <span className="font-normal text-muted-foreground">({group.length})</span></h2>
            {group.map((c) => (
              <Link key={c.id} className={`${card} block space-y-1 hover:bg-muted/50`} href={`/replacements/${c.id}`}>
                <p className="text-sm font-medium">For {c.placements?.employee_name} <span className="font-normal text-muted-foreground">· {c.vacancies?.designation} · {c.clients?.name}</span></p>
                <p className="text-xs text-muted-foreground">
                  {c.code} · find by {c.deadline}
                  {status === 'open' && c.deadline < now && <span className="ml-1 font-medium text-destructive">Overdue</span>}
                </p>
              </Link>
            ))}
          </section>
        )
      })}
    </div>
  )
}
