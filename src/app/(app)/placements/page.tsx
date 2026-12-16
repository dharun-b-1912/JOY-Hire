import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, input } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { Button } from '@/components/ui/button'
import { statusLabels } from './labels'

type Row = { id: string; code: string; employee_name: string; joining_date: string; status: string; clients: { name: string } | null }

export default async function PlacementsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { status } = await searchParams
  const db = await createClient()
  let query = db.from('placements').select('id, code, employee_name, joining_date, status, clients(name)').order('created_at', { ascending: false })
  if (status && status in statusLabels) query = query.eq('status', status)
  const { data, error } = await query.returns<Row[]>()
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Placements</h1>
      <form className="flex gap-2">
        <select className={`${input} !mt-0`} name="status" defaultValue={status ?? ''} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(statusLabels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Button variant="outline" className="h-11">Filter</Button>
      </form>
      {data.length === 0 && <p className="text-sm text-muted-foreground">No placements found. A placement starts with “Record joining” on a candidate at Joining pending.</p>}
      <ul className="space-y-2">
        {data.map((p) => (
          <li key={p.id}>
            <Link className={`${card} block space-y-1 hover:bg-muted/50`} href={`/placements/${p.id}`}>
              <p className="text-sm font-medium">{p.employee_name}</p>
              <p className="text-xs text-muted-foreground">{p.code} · {p.clients?.name} · joined {p.joining_date} · {statusLabels[p.status]}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
