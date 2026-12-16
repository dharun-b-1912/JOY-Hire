'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function scheduleInterview(_: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const application = text(f, 'application_id')
  const at = text(f, 'at')
  if (!application || !at) return { error: 'Choose the candidate, date and time.' }
  const db = await createClient()
  // datetime-local has no zone; the office works in India time.
  const { error } = await db.from('interviews').insert({ application_id: application, at: `${at}+05:30`, mode: text(f, 'mode'), interviewer: text(f, 'interviewer') })
  if (error) return { error: friendly(error) }
  revalidatePath('/interviews')
  return { message: 'Interview scheduled.', ok: Date.now() }
}

export async function saveResult(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  if (!text(f, 'result')) return { error: 'Choose the result.' }
  const db = await createClient()
  const { error } = await db.from('interviews').update({ result: text(f, 'result'), remarks: text(f, 'remarks') }).eq('id', id).select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath('/interviews')
  return { message: 'Saved.' }
}
