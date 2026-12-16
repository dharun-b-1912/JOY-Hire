import type { createClient } from '@/lib/supabase/server'

type Db = Awaited<ReturnType<typeof createClient>>

/** Uploads the client's confirmation and records it against the placement. */
export async function saveEvidence(db: Db, placement: string, f: FormData): Promise<{ id: string } | { error: string }> {
  const file = f.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'Attach the client’s email or letter.' }
  if (file.size > 10 * 1024 * 1024) return { error: 'The file is larger than 10 MB.' }
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return { error: 'Upload a PDF, JPG or PNG.' }
  const path = `${placement}/${crypto.randomUUID()}`
  const up = await db.storage.from('evidence').upload(path, file, { contentType: file.type })
  if (up.error) return { error: `Upload failed: ${up.error.message}` }
  const { data, error } = await db.from('placement_evidence').insert({ placement_id: placement, path }).select('id').single()
  if (error) return { error: error.message }
  return { id: data.id }
}
