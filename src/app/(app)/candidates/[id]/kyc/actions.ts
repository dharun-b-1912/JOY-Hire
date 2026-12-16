'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export async function recordConsent(candidate: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const purpose = text(f, 'purpose')
  if (!purpose || f.get('agreed') !== 'on') return { error: 'Confirm that the candidate agreed, and say what the documents are for.' }
  const db = await createClient()
  const { error } = await db.from('candidates').update({ consent_at: new Date().toISOString(), consent_purpose: purpose }).eq('id', candidate).select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath(`/candidates/${candidate}`)
  return null
}

export async function uploadDocument(candidate: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const file = f.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a file.' }
  if (file.size > 10 * 1024 * 1024) return { error: 'The file is larger than 10 MB.' }
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return { error: 'Upload a PDF, JPG or PNG.' }
  const last4 = text(f, 'id_last4')?.toUpperCase() ?? null
  if (last4 && !/^[0-9A-Z]{4}$/.test(last4)) return { error: 'Enter only the last 4 characters of the ID number.' }

  const db = await createClient()
  const path = `${candidate}/${crypto.randomUUID()}`
  const up = await db.storage.from('kyc').upload(path, file, { contentType: file.type })
  if (up.error) return { error: `Upload failed: ${up.error.message}` }
  const { error } = await db.from('kyc_documents').insert({ candidate_id: candidate, kind: text(f, 'kind'), path, id_last4: last4 })
  if (error) return { error: friendly(error) }
  revalidatePath(`/candidates/${candidate}`)
  return { message: 'Uploaded.', ok: Date.now() }
}

export async function openDocument(id: string): Promise<{ url: string } | { error: string }> {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data: path, error } = await db.rpc('open_kyc_document', { p_document: id })
  if (error) return { error: friendly(error) }
  const signed = await db.storage.from('kyc').createSignedUrl(path as string, 60)
  if (signed.error) return { error: signed.error.message }
  return { url: signed.data.signedUrl }
}

export async function verifyDocument(candidate: string, id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const status = text(f, 'status')
  const remarks = text(f, 'remarks')
  if (status !== 'verified' && !remarks) return { error: 'Add a note saying why.' }
  const db = await createClient()
  const { error } = await db.rpc('verify_kyc_document', { p_document: id, p_status: status, p_remarks: remarks })
  if (error) return { error: friendly(error) }
  revalidatePath(`/candidates/${candidate}`)
  return { message: 'Saved.' }
}
