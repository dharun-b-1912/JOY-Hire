'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

const errors: Record<string, string> = {
  'already sent': 'You have already sent this answer for this person, and JOY has not dealt with it yet.',
  'invalid answer': 'Give the date for joined, left or completed. The date cannot be in the future.',
  'not found': 'This placement can no longer be answered. Refresh the page.',
  'already decided': 'This was already marked as dealt with. Refresh the page.',
}
const explain = (error: { code?: string; message: string }) => ({ error: errors[error.message] ?? friendly(error) })

export async function sendResponse(placement: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('client_hr')
  const db = await createClient()
  const { error } = await db.rpc('submit_client_response', { p_placement: placement, p_kind: text(f, 'kind'), p_on: text(f, 'event_date'), p_remarks: text(f, 'remarks') })
  if (error) return explain(error)
  revalidatePath('/portal/confirmations')
  return { message: 'Sent to JOY.' }
}

export async function markResponseHandled(id: string): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const { error } = await db.rpc('mark_client_response_handled', { p_id: id })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}
