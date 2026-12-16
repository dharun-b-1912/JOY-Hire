import { requireRole } from '@/lib/auth'
import { card } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { portalStatus, type PortalPlacement } from '../labels'

export default async function PortalPlacementsPage() {
  await requireRole('client_hr')
  const db = await createClient()
  const { data, error } = await db.rpc('portal_placements')
  if (error) throw new Error(error.message)
  const rows = data as PortalPlacement[]
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">My placements</h1>
        <p className="mt-1 text-sm text-muted-foreground">Everyone JOY has placed with your company.</p>
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">There are no placements to show yet.</p>}
      {rows.map((p) => (
        <section key={p.id} className={`${card} space-y-2 text-sm`}>
          <h2 className="flex flex-wrap justify-between gap-2 text-base font-semibold">{p.employee_name}<span className="text-sm font-normal text-muted-foreground">{portalStatus[p.status] ?? p.status}</span></h2>
          <p className="text-muted-foreground">{[p.designation, p.department, p.branch, p.employee_code, p.code].filter(Boolean).join(' · ')}</p>
          <p>Joined {p.joining_date} · Guarantee ends {p.end_date}{p.last_working_date ? ` · Last working day ${p.last_working_date}` : ''}</p>
        </section>
      ))}
    </div>
  )
}
