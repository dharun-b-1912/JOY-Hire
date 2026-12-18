'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function addCost(_: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'accounts')
  const { error } = await (await createClient()).from('costs')
    .insert({ spent_on: text(f, 'spent_on'), category: text(f, 'category'), amount: text(f, 'amount'), note: text(f, 'note') })
  if (error) return { error: friendly(error) }
  revalidatePath('/costs')
  return { message: 'Saved.' }
}

export async function removeCost(id: string, _: Result): Promise<Result> {
  await requireRole('super_admin', 'accounts')
  const { error } = await (await createClient()).from('costs').delete().eq('id', id).select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath('/costs')
  return { message: 'Removed.' }
}
