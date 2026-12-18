'use server'
import { revalidatePath } from 'next/cache'
import { parseDays } from '@/lib/activity'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function saveDefaults(_: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin')
  const days = parseDays(text(f, 'follow_up_days') ?? '')
  if (!days) return { error: 'Write the call days as numbers with commas, for example 1, 7, 30. Up to 30 of them.' }
  const { error } = await (await createClient()).from('app_defaults')
    .update({ fee_percent: text(f, 'fee_percent'), retention_days: text(f, 'retention_days'), follow_up_days: days, incentive_percent: text(f, 'incentive_percent') })
    .eq('id', 'defaults').select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath('/', 'layout')
  return { message: 'Saved.' }
}
