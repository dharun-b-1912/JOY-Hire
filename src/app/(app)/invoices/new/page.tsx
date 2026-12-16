import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { isBillable } from '@/lib/billing'
import { card, input, label, today } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { issueInvoice } from '../actions'

type Row = {
  id: string; code: string; employee_name: string; status: string; attempt: number; joining_date: string
  placement_fees: { fee: number | null; gst_applicable: boolean | null } | { fee: number | null; gst_applicable: boolean | null }[] | null
  ledger_entries: { kind: string }[]
  invoice_items: { total: number; invoice_id: string }[]
}

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireRole('super_admin', 'accounts')
  const id = (await searchParams).client ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const db = await createClient()
  const [client, placements, settings] = await Promise.all([
    db.from('clients').select('name, invoice_on').eq('id', id).maybeSingle(),
    db.from('placements').select('id, code, employee_name, status, attempt, joining_date, placement_fees(fee, gst_applicable), ledger_entries(kind), invoice_items(total, invoice_id)')
      .eq('client_id', id).in('status', ['live', 'completed', 'left_early']).eq('attempt', 0).order('joining_date').returns<Row[]>(),
    db.from('billing_settings').select('gst_percent').maybeSingle(),
  ])
  for (const r of [client, placements, settings]) if (r.error) throw new Error(r.error.message)
  if (!client.data) notFound()
  const invoiceOn = client.data.invoice_on as string
  const credits = await db.from('credit_notes').select('invoice_id, placement_id, total, invoices!inner(client_id)').eq('invoices.client_id', id)
  if (credits.error) throw new Error(credits.error.message)
  const rows = placements.data!.flatMap((p) => {
    const f = Array.isArray(p.placement_fees) ? p.placement_fees[0] : p.placement_fees
    const fee = Number(f?.fee ?? 0)
    const lines = p.invoice_items.map((i) => ({
      total: Number(i.total),
      credited: credits.data.filter((c) => c.invoice_id === i.invoice_id && c.placement_id === p.id).reduce((s, c) => s + Number(c.total), 0),
    }))
    return isBillable({ status: p.status, attempt: p.attempt, invoiceOn, fee, recovered: p.ledger_entries.some((l) => l.kind === 'recovery'), lines }) ? [{ ...p, fee, gst: f?.gst_applicable !== false }] : []
  })
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link className="text-sm text-primary underline" href="/invoices">Invoices & collections</Link>
        <h1 className="mt-2 text-2xl font-semibold">Invoice {client.data.name}</h1>
      </div>
      {!settings.data && <p className="text-sm text-destructive">Your company’s billing details are not filled in yet. A Super Admin adds them under <Link className="underline" href="/settings/billing">Settings → Billing details</Link>.</p>}
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No placements are waiting to be invoiced for this client.</p> : (
        <ActionForm action={issueInvoice.bind(null, id)} submit="Issue invoice" className={`${card} space-y-4`}>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Who is on this invoice</legend>
            {rows.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" name="placement" value={p.id} defaultChecked className="size-5 accent-emerald-700" />
                <span className="flex-1">{p.employee_name} <span className="text-muted-foreground">· {p.code} · joined {p.joining_date}</span></span>
                <span className="tabular-nums">{inr(p.fee)}{p.gst ? '' : ' · no GST'}</span>
              </label>
            ))}
          </fieldset>
          <label className={label}>Invoice date<input className={input} type="date" name="issue_date" defaultValue={today()} max={today()} required /></label>
          <label className={label}>GST %<input className={input} type="number" name="gst_percent" defaultValue={rows.every((p) => !p.gst) ? 0 : settings.data?.gst_percent ?? 18} min="0" max="100" step="0.01" required /></label>
          <p className="text-xs text-muted-foreground">An issued invoice cannot be edited. A mistake is corrected with a credit note.</p>
        </ActionForm>
      )}
    </div>
  )
}
