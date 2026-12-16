'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function saveBillingSettings(id: string | null, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin')
  const db = await createClient()
  const row = {
    legal_name: text(f, 'legal_name'), address: text(f, 'address'), gstin: text(f, 'gstin'),
    state_code: text(f, 'state_code'), bank_details: text(f, 'bank_details'), gst_percent: text(f, 'gst_percent'),
  }
  const q = id ? db.from('billing_settings').update(row).eq('id', id) : db.from('billing_settings').insert(row)
  const { error } = await q.select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath('/', 'layout')
  return { message: 'Saved.' }
}
