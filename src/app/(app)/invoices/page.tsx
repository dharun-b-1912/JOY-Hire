import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { ageBucket, isBillable } from '@/lib/billing'
import { card, today } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { invoiceStatus } from './labels'

type Balance = { id: string; number: string; issue_date: string; due_date: string; total: number; outstanding: number; status: string; client_id: string }
type Candidate = {
  id: string; status: string; attempt: number; client_id: string
  clients: { name: string; invoice_on: string } | null
  placement_fees: { fee: number | null } | { fee: number | null }[] | null
  ledger_entries: { kind: string }[]
  invoice_items: { amount: number; invoice_id: string; invoices: { gst_percent: number } | null }[]
}

export default async function InvoicesPage() {
  const me = await requireRole('super_admin', 'management', 'accounts')
  const db = await createClient()
  const [balances, placements, credits] = await Promise.all([
    db.from('invoice_balances').select('*').order('issue_date', { ascending: false }).returns<Balance[]>(),
    db.from('placements').select('id, status, attempt, client_id, clients(name, invoice_on), placement_fees(fee), ledger_entries(kind), invoice_items(amount, invoice_id, invoices(gst_percent))')
      .in('status', ['live', 'completed', 'left_early']).eq('attempt', 0).returns<Candidate[]>(),
    db.from('credit_notes').select('invoice_id, placement_id, total').returns<{ invoice_id: string; placement_id: string; total: number }[]>(),
  ])
  for (const r of [balances, placements, credits]) if (r.error) throw new Error(r.error.message)
  const ready = new Map<string, { name: string; count: number; fees: number }>()
  for (const p of placements.data!) {
    const f = Array.isArray(p.placement_fees) ? p.placement_fees[0] : p.placement_fees
    const fee = Number(f?.fee ?? 0)
    const lines = p.invoice_items.map((i) => ({
      amount: Number(i.amount), gstPercent: Number(i.invoices?.gst_percent ?? 0),
      credited: credits.data!.filter((c) => c.invoice_id === i.invoice_id && c.placement_id === p.id).reduce((s, c) => s + Number(c.total), 0),
    }))
    if (!isBillable({ status: p.status, attempt: p.attempt, invoiceOn: p.clients?.invoice_on ?? 'joining', fee, recovered: p.ledger_entries.some((l) => l.kind === 'recovery'), lines })) continue
    const row = ready.get(p.client_id) ?? { name: p.clients?.name ?? '', count: 0, fees: 0 }
    ready.set(p.client_id, { ...row, count: row.count + 1, fees: row.fees + fee })
  }
  const now = today()
  const ages = ['Not yet due', '1–30 days', '31–60 days', '61–90 days', 'Over 90 days'].map((b) => [b, balances.data!
    .filter((i) => i.outstanding > 0 && ageBucket(i.due_date, now) === b).reduce((s, i) => s + Number(i.outstanding), 0)] as const)
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Invoices & collections</h1>
        <Link className="flex min-h-11 items-center text-sm text-primary underline" href="/invoices/statement">Client statement</Link>
      </div>
      <section className="space-y-2">
        <h2 className="font-semibold">Owed to you, by how late it is</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {ages.map(([k, v]) => (
            <div key={k} className={`${card} !p-3`}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 font-semibold tabular-nums">{inr(v)}</dd></div>
          ))}
        </dl>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Ready to invoice</h2>
        {ready.size === 0 && <p className="text-sm text-muted-foreground">No placements are waiting to be invoiced.</p>}
        {[...ready].map(([id, r]) => (
          <div key={id} className={`${card} flex items-center justify-between gap-3 !p-3 text-sm`}>
            <span><span className="font-medium">{r.name}</span> <span className="text-muted-foreground">· {r.count} {r.count === 1 ? 'person' : 'people'} · {inr(r.fees)} before GST</span></span>
            {me.role !== 'management' && <Link className="flex min-h-11 shrink-0 items-center text-primary underline" href={`/invoices/new?client=${id}`}>Create invoice</Link>}
          </div>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Invoices</h2>
        {balances.data!.length === 0 && <p className="text-sm text-muted-foreground">No invoices yet.</p>}
        {balances.data!.map((i) => (
          <Link key={i.id} href={`/invoices/${i.id}`} className={`${card} flex min-h-11 items-center justify-between gap-3 !p-3 text-sm hover:bg-muted/50`}>
            <span><span className="font-medium">{i.number}</span> <span className="text-muted-foreground">· {i.issue_date} · {inr(i.total)}</span></span>
            <span className={`shrink-0 text-xs ${i.status === 'overdue' ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{invoiceStatus[i.status]}{i.outstanding > 0 ? ` · ${inr(i.outstanding)} owed` : ''}</span>
          </Link>
        ))}
      </section>
    </div>
  )
}
