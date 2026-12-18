import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const db = await createClient()
  const { data: row } = await db.from('client_files').select('path, content_type').eq('id', (await params).id).maybeSingle()
  const file = row && (await db.storage.from('client-files').download(row.path)).data
  if (!row || !file) return new Response('This file could not be opened.', { status: 404 })
  return new Response(file, {
    headers: { 'Content-Type': row.content_type, 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}
