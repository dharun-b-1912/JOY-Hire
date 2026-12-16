import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { PrintButton } from '../print-button'

type Row = {
  number: string; issue_date: string; total: number
  receipts: { received_on: string; amount: number; tds: number }[]
  credit_notes: { number: string; issue_date: string; total: number; settlement: string }[]
}
const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

export default async function StatementPage({ searchParams }: { searchParams: Promise<{ client?: string; from?: string; to?: string }> }) {
  await requireRole('super_admin', 'management', 'accounts')
  const q = await searchParams
  const from = date(q.from), to = date(q.to)
  const client = /^[0-9a-f-]{36}$/i.test(q.client ?? '') ? q.client! : null
  const db = await createClient()
  const clients = await db.from('clients').select('id, name').order('name')
  if (clients.error) throw new Error(clients.error.message)
  let lines: { date: string; what: string; amount: number }[] = []
  let opening = 0
  if (client) {
    const { data, error } = await db.from('invoices')
      .select('number, issue_date, total, receipts(received_on, amount, tds), credit_notes(number, issue_date, total, settlement)')
      .eq('client_id', client).returns<Row[]>()
    if (error) throw new Error(error.message)
    const all = data.flatMap((i) => [
      { date: i.issue_date, what: `Invoice ${i.number}`, amount: Number(i.total) },
      ...i.receipts.map((r) => ({ date: r.received_on, what: `${Number(r.amount) + Number(r.tds) < 0 ? 'Payment reversed' : 'Payment'} against ${i.number}${Number(r.tds) !== 0 ? ` (incl. TDS ${inr(Math.abs(r.tds))})` : ''}`, amount: -(Number(r.amount) + Number(r.tds)) })),
      ...i.credit_notes.filter((c) => c.settlement !== 'refund').map((c) => ({ date: c.issue_date, what: `Credit note ${c.number}${c.settlement === 'adjust_future' ? ' (held for future invoices)' : ''}`, amount: -Number(c.total) })),
    ]).sort((a, b) => a.date.localeCompare(b.date))
    opening = from ? all.filter((l) => l.date < from).reduce((s, l) => s + l.amount, 0) : 0
    lines = all.filter((l) => (!from || l.date >= from) && (!to || l.date <= to))
  }
  const closing = opening + lines.reduce((s, l) => s + l.amount, 0)
  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link className="text-sm text-primary underline" href="/invoices">Invoices & collections</Link>
        {client && <PrintButton />}
      </div>
      <h1 className="text-2xl font-semibold">Client statement</h1>
      <form className="grid gap-3 sm:grid-cols-2 print:hidden">
        <label className={`${label} sm:col-span-2`}>Client
          <select className={input} name="client" defaultValue={client ?? ''} required>
            <option value="">Choose a client</option>
            {clients.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className={label}>From<input className={input} type="date" name="from" defaultValue={from ?? ''} /></label>
        <label className={label}>To<input className={input} type="date" name="to" defaultValue={to ?? ''} /></label>
        <div><Button variant="outline" className="h-11">Show</Button></div>
      </form>
      {client && (
        <section className={`${card} space-y-3 text-sm`}>
          <p className="font-medium">{clients.data.find((c) => c.id === client)?.name}{from || to ? ` · ${from ?? 'start'} to ${to ?? 'today'}` : ''}</p>
          <div className="flex justify-between"><span className="text-muted-foreground">Owed at the start</span><span className="tabular-nums">{inr(opening)}</span></div>
          <ul className="divide-y border-y">
            {lines.length === 0 && <li className="py-2 text-muted-foreground">Nothing in this period.</li>}
            {lines.map((l, n) => (
              <li key={n} className="flex justify-between gap-3 py-2"><span>{l.date} · {l.what}</span><span className="shrink-0 tabular-nums">{inr(l.amount)}</span></li>
            ))}
          </ul>
          <div className="flex justify-between font-semibold"><span>{closing < 0 ? 'Balance at the end (negative is credit held for the client)' : 'Owed at the end'}</span><span className="tabular-nums">{inr(closing)}</span></div>
        </section>
      )}
    </div>
  )
}
