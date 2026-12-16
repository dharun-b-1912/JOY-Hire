'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { normalizeMobile } from '@/lib/phone'
import { createClient } from '@/lib/supabase/server'

export async function addApplication(vacancy: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const typed = text(f, 'candidate') ?? ''
  const mobile = normalizeMobile(typed)
  const db = await createClient()
  const { data: c } = await db.from('candidates').select('id, full_name')
    .eq(mobile ? 'mobile' : 'code', mobile ?? typed.toUpperCase()).maybeSingle()
  if (!c) return { error: 'No candidate has that mobile number or ID. Register them first.', link: { href: '/candidates/new', label: 'Register a candidate' } }
  const { error } = await db.from('applications').insert({ candidate_id: c.id, vacancy_id: vacancy })
  if (error) {
    if (error.code === '23505') return { error: `${c.full_name} is already in this vacancy.` }
    if (error.code === '42501') return { error: 'Candidates can only be added to an open vacancy that is yours to work on.' }
    return { error: friendly(error) }
  }
  revalidatePath(`/vacancies/${vacancy}`)
  return { message: `${c.full_name} added.`, ok: Date.now() }
}

export async function moveApplication(vacancy: string, id: string, from: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { error } = await db.rpc('move_application', { p_id: id, p_from: from, p_to: text(f, 'to'), p_remarks: text(f, 'remarks') })
  if (error) {
    if (error.message === 'stale') return { error: 'Someone else has already moved this candidate. Refresh the page and check.' }
    if (error.message === 'remarks are required') return { error: 'Add a note saying why.' }
    return { error: friendly(error) }
  }
  revalidatePath(`/vacancies/${vacancy}`)
  return null
}
