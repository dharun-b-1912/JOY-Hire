import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { statusLabels } from '../placements/labels'

type Row = { id: string; code: string; employee_name: string; status: string; joining_date: string; clients: { name: string } | null }
type Totals = { gross: number; under_guarantee: number; secured: number; reversed: number; recovered: number; net: number }

export default async function RevenuePage({ searchParams }: { searchParams: Promise<{ month?: string; client?: string }> }) {
  await requireRole('super_admin', 'management', 'accounts')
  const q = await searchParams
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? '') ? q.month! : null
  const client = /^[0-9a-f-]{36}$/i.test(q.client ?? '') ? q.client! : null
  let from: string | null = null, to: string | null = null
  if (month) {
    const [y, m] = month.split('-').map(Number)
    from = `${month}-01`
    to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  }
  const db = await createClient()
  let list = db.from('placements').select('id, code, employee_name, status, joining_date, clients(name)')
    .in('status', ['live', 'completed', 'left_early']).eq('attempt', 0).order('joining_date', { ascending: false })
  if (from && to) list = list.gte('joining_date', from).lte('joining_date', to)
  if (client) list = list.eq('client_id', client)
  const [totals, placements, clients] = await Promise.all([
    db.rpc('revenue_summary', { p_from: from, p_to: to, p_client: client }).single<Totals>(),
    list.returns<Row[]>(),
    db.from('clients').select('id, name').order('name'),
  ])
  for (const r of [totals, placements, clients]) if (r.error) throw new Error(r.error.message)
  const t = totals.data!
  const tiles = [
    ['Gross fees', t.gross], ['Under guarantee', t.under_guarantee], ['Secured', t.secured], ['Reversed', t.reversed], ['Recovered', t.recovered], ['Net fees', t.net],
  ] as const
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Revenue</h1>
        <p className="mt-1 text-sm text-muted-foreground">Consulting fees by joining date. GST not included.</p>
      </div>
      <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className={label}>Joining month<input className={input} type="month" name="month" defaultValue={month ?? ''} /></label>
        <label className={label}>Client
          <select className={input} name="client" defaultValue={client ?? ''}>
            <option value="">All clients</option>
            {clients.data!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <Button variant="outline" className="h-11">Filter</Button>
      </form>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map(([k, v]) => (
          <div key={k} className={`${card} !p-3`}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-1 font-semibold tabular-nums">{inr(v)}</dd>
          </div>
        ))}
      </dl>
      <section className="space-y-2">
        <h2 className="font-semibold">Placements behind these numbers</h2>
        {placements.data!.length === 0 && <p className="text-sm text-muted-foreground">No approved placements for this filter.</p>}
        {placements.data!.map((p) => (
          <Link key={p.id} className={`${card} block space-y-1 hover:bg-muted/50`} href={`/placements/${p.id}`}>
            <p className="text-sm font-medium">{p.employee_name} <span className="font-normal text-muted-foreground">· {p.clients?.name}</span></p>
            <p className="text-xs text-muted-foreground">{p.code} · joined {p.joining_date} · {statusLabels[p.status]}</p>
          </Link>
        ))}
      </section>
    </div>
  )
}
