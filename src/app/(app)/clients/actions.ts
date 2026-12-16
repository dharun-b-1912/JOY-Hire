'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

const editor = async () => {
  await requireRole('super_admin', 'hr_manager')
  return createClient()
}

const details = (f: FormData) => ({
  name: text(f, 'name'),
  industry: text(f, 'industry'),
  gstin: text(f, 'gstin'),
  registration_no: text(f, 'registration_no'),
  registered_address: text(f, 'registered_address'),
  invoice_on: f.get('invoice_on') === 'completion' ? 'completion' : 'joining',
})

export async function createClientCompany(_: Result, f: FormData): Promise<Result> {
  const db = await editor()
  if (!text(f, 'name')) return { error: 'Enter the company name.' }
  const { data, error } = await db.from('clients').insert(details(f)).select('id').single()
  if (error) return { error: friendly(error) }
  redirect(`/clients/${data.id}?tab=terms`)
}

export async function updateClientCompany(id: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  if (!text(f, 'name')) return { error: 'Enter the company name.' }
  const { error } = await db.from('clients').update({ ...details(f), is_active: f.get('is_active') === 'on' }).eq('id', id).select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath(`/clients/${id}`)
  return { message: 'Saved.' }
}

export async function addBranch(id: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  if (!text(f, 'name')) return { error: 'Enter the branch name.' }
  const { error } = await db.from('client_branches').insert({ client_id: id, name: text(f, 'name'), address: text(f, 'address') })
  if (error) return { error: friendly(error) }
  revalidatePath(`/clients/${id}`)
  return { ok: Date.now() }
}

export async function addContact(id: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  if (!text(f, 'name')) return { error: 'Enter the contact name.' }
  const { error } = await db.from('client_contacts').insert({ client_id: id, kind: text(f, 'kind'), name: text(f, 'name'), phone: text(f, 'phone'), email: text(f, 'email') })
  if (error) return { error: friendly(error) }
  revalidatePath(`/clients/${id}`)
  return { ok: Date.now() }
}

export async function addTerms(id: string, _: Result, f: FormData): Promise<Result> {
  const db = await editor()
  const overrides = (JSON.parse(String(f.get('overrides') || '[]')) as Record<string, string>[]).map((o) => ({
    scope: o.scope,
    match: o.match,
    fee_percent: o.fee_percent || null,
    retention_days: o.retention_days || null,
  }))
  if (overrides.some((o) => !o.match || (!o.fee_percent && !o.retention_days)))
    return { error: 'Each exception needs a name and a fee % or retention days.' }
  const { error } = await db.rpc('create_agreement', {
    p_client: id,
    p_terms: {
      effective_from: text(f, 'effective_from'),
      effective_to: text(f, 'effective_to'),
      fee_percent: text(f, 'fee_percent'),
      retention_days: text(f, 'retention_days'),
      replacement_policy: text(f, 'replacement_policy'),
      replacement_deadline_days: text(f, 'replacement_deadline_days'),
      credit_days: text(f, 'credit_days'),
      gst_applicable: f.get('gst_applicable') === 'on',
    },
    p_overrides: overrides,
  })
  if (error) return { error: friendly(error) }
  revalidatePath(`/clients/${id}`)
  return { message: 'New terms saved.' }
}
