'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function logFollowUp(placement: string, day: number, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { error } = await db.from('follow_ups').insert({
    placement_id: placement, day, channel: text(f, 'channel'), outcome: text(f, 'outcome'), risk: text(f, 'risk'), remarks: text(f, 'remarks'),
    issues: f.getAll('issues').map(String), next_date: text(f, 'next_date') || null,
  })
  if (error) return { error: friendly(error) }
  revalidatePath('/', 'layout')
  return { message: 'Saved.' }
}
