'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { saveEvidence } from './evidence'
import { placementErrors } from './labels'

const explain = (error: { code?: string; message: string }) => ({ error: placementErrors[error.message] ?? friendly(error) })

export async function submitJoining(application: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data, error } = await db.rpc('submit_joining', {
    p_application: application, p_joining: text(f, 'joining_date'),
    p_annual_ctc: text(f, 'annual_ctc'), p_employee_code: text(f, 'employee_code'),
  })
  if (error?.code === '23505') return { error: 'A joining has already been recorded for this candidate. It is under Placements.' }
  if (error) return explain(error)
  revalidatePath('/placements')
  redirect(`/placements/${data}`)
}

export async function decideJoining(id: string, approve: boolean, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const { error } = await db.rpc('decide_joining', { p_placement: id, p_approve: approve, p_remarks: text(f, 'remarks') })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}

export async function confirmCompletion(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const evidence = await saveEvidence(db, id, f)
  if ('error' in evidence) return evidence
  const { error } = await db.rpc('confirm_completion', { p_placement: id, p_evidence: evidence.id, p_remarks: text(f, 'remarks') })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}

export async function submitExit(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { error } = await db.rpc('submit_exit', { p_placement: id, p_last_day: text(f, 'last_day'), p_reason: text(f, 'reason') })
  if (error?.code === '23505') return { error: 'An exit has already been recorded for this person. Refresh the page.' }
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}

export async function decideExit(placement: string, id: string, approve: boolean, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const db = await createClient()
  const answer = text(f, 'completed')
  let evidence: string | null = null
  if (approve && answer === 'yes') {
    const saved = await saveEvidence(db, placement, f)
    if ('error' in saved) return saved
    evidence = saved.id
  }
  const { error } = await db.rpc('decide_exit', {
    p_exit: id, p_approve: approve, p_last_day_completed: answer === null ? null : answer === 'yes',
    p_evidence: evidence, p_remarks: text(f, 'remarks'),
  })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return null
}

export async function correctPlacement(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin')
  const db = await createClient()
  const { error } = await db.rpc('correct_placement', {
    p_placement: id, p_joining: text(f, 'joining_date'), p_annual_ctc: text(f, 'annual_ctc'), p_reason: text(f, 'reason'),
  })
  if (error) return explain(error)
  revalidatePath('/', 'layout')
  return { message: 'Correction saved.' }
}
