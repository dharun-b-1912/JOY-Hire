'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { placementErrors } from '../placements/labels'

const explain = (error: { code?: string; message: string }) => ({ error: placementErrors[error.message] ?? friendly(error) })

export async function assignReplacement(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const { error } = await db.rpc('assign_replacement', { p_case: id, p_recruiter: text(f, 'recruiter_id') })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return { message: 'Recruiter assigned.' }
}

export async function closeReplacement(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const { error } = await db.rpc('close_replacement', { p_case: id, p_reason: text(f, 'reason') })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}

export async function submitReplacementJoining(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data, error } = await db.rpc('submit_replacement_joining', {
    p_case: id, p_application: text(f, 'application_id'), p_joining: text(f, 'joining_date'), p_employee_code: text(f, 'employee_code'),
  })
  if (error?.code === '23505') return { error: 'A joining has already been recorded for this candidate. It is under Placements.' }
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  redirect(`/placements/${data}`)
}

export async function approveRecovery(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const { error } = await db.rpc('approve_recovery', { p_case: id, p_remarks: text(f, 'remarks') })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}
