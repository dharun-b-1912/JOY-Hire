import Link from 'next/link'
import { notFound } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { issueCreditNote, recordReceipt, reverseReceipt } from '../actions'
import { invoiceStatus, settlements } from '../labels'
import { PrintButton } from '../print-button'

type Invoice = {
  id: string; number: string; issue_date: string; due_date: string; gst_percent: number
  taxable: number; cgst: number; sgst: number; igst: number; total: number
  seller: { legal_name: string; address: string; gstin: string | null; bank_details: string | null }
  buyer: { name: string; gstin: string | null; address: string | null }
  invoice_items: { placement_id: string; description: string; amount: number }[]
  receipts: { id: string; received_on: string; amount: number; tds: number; reference: string | null; reverses_id: string | null }[]
  credit_notes: { id: string; number: string; issue_date: string; total: number; reason: string; settlement: string }[]
}

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'accounts')
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const db = await createClient()
  const [invoice, balance] = await Promise.all([
    db.from('invoices').select('*, invoice_items(placement_id, description, amount), receipts(id, received_on, amount, tds, reference, reverses_id), credit_notes(id, number, issue_date, total, reason, settlement)').eq('id', id).maybeSingle<Invoice>(),
    db.from('invoice_balances').select('outstanding, status').eq('id', id).maybeSingle<{ outstanding: number; status: string }>(),
  ])
  for (const r of [invoice, balance]) if (r.error) throw new Error(r.error.message)
  const i = invoice.data, b = balance.data
  if (!i || !b) notFound()
  const editor = me.role !== 'management'
  const reversed = new Set(i.receipts.map((r) => r.reverses_id))
  const sums: [string, number][] = [['Consulting fees', i.taxable]]
  if (Number(i.cgst) > 0) sums.push([`CGST ${i.gst_percent / 2}%`, i.cgst], [`SGST ${i.gst_percent / 2}%`, i.sgst])
  if (Number(i.igst) > 0) sums.push([`IGST ${Number(i.gst_percent)}%`, i.igst])
  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link className="text-sm text-primary underline" href="/invoices">Invoices & collections</Link>
        <PrintButton />
      </div>
      <article className={`${card} space-y-5 text-sm print:border-0 print:p-0`}>
        <header className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-base font-semibold">{i.seller.legal_name}</p>
            <p className="whitespace-pre-line">{i.seller.address}</p>
            {i.seller.gstin && <p>GSTIN {i.seller.gstin}</p>}
          </div>
          <div className="sm:text-right">
            <h1 className="text-lg font-semibold">Tax invoice</h1>
            <p>{i.number}</p>
            <p>Date {i.issue_date}</p>
            <p>Due {i.due_date}</p>
          </div>
        </header>
        <div>
          <p className="text-muted-foreground">Billed to</p>
          <p className="font-medium">{i.buyer.name}</p>
          {i.buyer.address && <p className="whitespace-pre-line">{i.buyer.address}</p>}
          {i.buyer.gstin && <p>GSTIN {i.buyer.gstin}</p>}
        </div>
        <ul className="divide-y border-y">
          {i.invoice_items.map((it) => (
            <li key={it.placement_id} className="flex justify-between gap-4 py-2"><span>{it.description}</span><span className="shrink-0 tabular-nums">{inr(it.amount)}</span></li>
          ))}
        </ul>
        <dl className="ml-auto max-w-xs space-y-1">
          {sums.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd className="tabular-nums">{inr(v)}</dd></div>)}
          <div className="flex justify-between gap-4 border-t pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{inr(i.total)}</dd></div>
        </dl>
        {i.seller.bank_details && <div><p className="text-muted-foreground">Pay to</p><p className="whitespace-pre-line">{i.seller.bank_details}</p></div>}
      </article>
      <div className="space-y-6 print:hidden">
        <p className="text-sm"><span className="font-medium">{invoiceStatus[b.status]}</span>{Number(b.outstanding) > 0 ? ` · ${inr(b.outstanding)} still owed` : ''}</p>
        {i.receipts.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">Payments</h2>
            {i.receipts.map((r) => (
              <div key={r.id} className={`${card} space-y-2 !p-3 text-sm`}>
                <p>{r.received_on} · {r.reverses_id ? 'Reversal of ' : ''}{inr(Math.abs(r.amount))}{Number(r.tds) !== 0 ? ` + TDS ${inr(Math.abs(r.tds))}` : ''}{r.reference ? ` · ${r.reference}` : ''}{reversed.has(r.id) ? ' · reversed' : ''}</p>
                {editor && !r.reverses_id && !reversed.has(r.id) && (
                  <details>
                    <summary className="min-h-11 cursor-pointer content-center text-primary">This was recorded by mistake</summary>
                    <ActionForm action={reverseReceipt.bind(null, r.id)} submit="Reverse this payment" variant="outline" className="space-y-2">{null}</ActionForm>
                  </details>
                )}
              </div>
            ))}
          </section>
        )}
        {editor && Number(b.outstanding) > 0 && (
          <ActionForm key={`pay-${i.receipts.length}-${b.outstanding}`} action={recordReceipt.bind(null, i.id, randomUUID())} submit="Record payment" className={`${card} space-y-3`}>
            <h2 className="font-semibold">Record a payment</h2>
            <label className={label}>Date received<input className={input} type="date" name="received_on" defaultValue={today()} max={today()} required /></label>
            <label className={label}>Amount received (₹)<input className={input} type="number" name="amount" min="0" step="0.01" required /></label>
            <label className={label}>TDS the client deducted (₹)<input className={input} type="number" name="tds" min="0" step="0.01" defaultValue="0" required /></label>
            <label className={label}>Bank reference (optional)<input className={input} name="reference" /></label>
          </ActionForm>
        )}
        {i.credit_notes.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">Credit notes</h2>
            {i.credit_notes.map((c) => (
              <p key={c.id} className={`${card} !p-3 text-sm`}>{c.number} · {c.issue_date} · {inr(c.total)} · {settlements[c.settlement]} · {c.reason}</p>
            ))}
          </section>
        )}
        {editor && (
          <details className={card}>
            <summary className="min-h-11 cursor-pointer content-center text-sm text-primary">Issue a credit note</summary>
            <ActionForm key={`cn-${i.credit_notes.length}`} action={issueCreditNote.bind(null, i.id)} submit="Issue credit note" className="space-y-3 pt-2">
              <label className={label}>For<select className={input} name="placement">{i.invoice_items.map((it) => <option key={it.placement_id} value={it.placement_id}>{it.description}</option>)}</select></label>
              <label className={label}>Amount including GST (₹)<input className={input} type="number" name="total" min="0.01" step="0.01" required /></label>
              <label className={label}>Why<input className={input} name="reason" required /></label>
              <label className={label}>What happens to the money<select className={input} name="settlement" defaultValue={Number(b.outstanding) > 0 ? 'reduce_due' : 'adjust_future'}>{Object.entries(settlements).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            </ActionForm>
          </details>
        )}
      </div>
    </div>
  )
}
