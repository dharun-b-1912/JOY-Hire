'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function holdCandidate(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const reason = text(f, 'reason')
  if (!reason) return { error: 'Say why this person should not be suggested.' }
  const { error } = await (await createClient()).rpc('hold_candidate', { p_candidate: id, p_reason: reason })
  if (error) return { error: friendly(error) }
  revalidatePath('/talent-pool')
  return null
}

export async function releaseCandidate(id: string): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const { error } = await (await createClient()).rpc('release_candidate', { p_candidate: id })
  if (error) return { error: friendly(error) }
  revalidatePath('/talent-pool')
  return null
}

export async function addFromPool(vacancy: string, candidate: string): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const { error } = await (await createClient()).from('applications').insert({ candidate_id: candidate, vacancy_id: vacancy })
  if (error && error.code !== '23505') {
    if (error.code === '42501') return { error: 'Candidates can only be added to an open vacancy that is yours to work on.' }
    return { error: friendly(error) }
  }
  revalidatePath(`/vacancies/${vacancy}`)
  return null
}
