'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

/** Removes the identity files listed for erasure. Safe to run again if it stops part way. */
export async function removeErasedFiles(candidate: string): Promise<Result> {
  await requireRole('super_admin')
  const db = await createClient()
  const left = await db.from('erasure_files').select('path').eq('candidate_id', candidate)
  if (left.error) return { error: friendly(left.error) }
  const paths = left.data.map((f) => f.path)
  if (paths.length > 0) {
    const gone = await db.storage.from('kyc').remove(paths)
    // Storage skips what it may not delete without saying so, so count what really went.
    if (gone.error || gone.data.length !== paths.length) return { error: 'Some identity files could not be removed. Try again.' }
    const { error } = await db.from('erasure_files').delete().in('path', paths)
    if (error) return { error: friendly(error) }
  }
  revalidatePath(`/candidates/${candidate}`)
  return { message: 'Identity files removed.' }
}

export async function erasePerson(candidate: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin')
  const { error } = await (await createClient()).rpc('erase_person', { p_candidate: candidate, p_confirm: text(f, 'confirm') ?? '' })
  if (error) {
    if (error.code === '22023') return { error: 'That is not this person’s code.' }
    if (error.code === '55000') return { error: 'This person is still under guarantee or waiting for joining approval. Finish the placement first.' }
    return { error: friendly(error) }
  }
  revalidatePath('/', 'layout')
  // The page shows a retry button if any file is left.
  const files = await removeErasedFiles(candidate)
  return files?.error ? files : { message: 'This person’s data has been deleted.' }
}

export async function eraseLead(lead: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin')
  const { error } = await (await createClient()).rpc('erase_lead', { p_lead: lead, p_confirm: text(f, 'confirm') ?? '' })
  if (error) {
    if (error.code === '22023') return { error: 'That is not this person’s mobile number.' }
    if (error.code === '55000') return { error: 'This person is also a candidate. Delete their data from the candidate page.' }
    return { error: friendly(error) }
  }
  revalidatePath('/calls', 'layout')
  redirect('/calls')
}
