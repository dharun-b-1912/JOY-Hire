'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { billingErrors } from './labels'

const editor = async () => {
  await requireRole('super_admin', 'accounts')
  return createClient()
}
const explain = (error: { code?: string; message: string }) => ({ error: billingErrors[error.message] ?? friendly(error) })

export async function issueInvoice(client: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  const placements = f.getAll('placement').map(String)
  if (placements.length === 0) return { error: 'Tick at least one person to invoice.' }
  const { data, error } = await db.rpc('issue_invoice', { p_client: client, p_placements: placements, p_issue: text(f, 'issue_date'), p_gst_percent: text(f, 'gst_percent') })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  redirect(`/invoices/${data}`)
}

export async function recordReceipt(invoice: string, request: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  const { error } = await db.rpc('record_receipt', {
    p_invoice: invoice, p_on: text(f, 'received_on'), p_amount: text(f, 'amount') ?? '0', p_tds: text(f, 'tds') ?? '0',
    p_reference: text(f, 'reference'), p_request: request,
  })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}

export async function reverseReceipt(id: string): Promise<Result> {
  const db = await editor()
  const { error } = await db.rpc('reverse_receipt', { p_receipt: id })
  if (error) return { error: error.code === '23505' ? 'That payment was already reversed.' : friendly(error) }
  revalidatePath('/', 'layout')
  return null
}

export async function issueCreditNote(invoice: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  const { error } = await db.rpc('issue_credit_note', {
    p_invoice: invoice, p_placement: text(f, 'placement'), p_total: text(f, 'total'), p_reason: text(f, 'reason'), p_settlement: text(f, 'settlement'),
  })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}
