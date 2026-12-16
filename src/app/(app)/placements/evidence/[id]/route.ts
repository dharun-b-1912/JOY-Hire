import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireRole('super_admin', 'management', 'hr_manager', 'accounts')
  const db = await createClient()
  const { data, error, response } = await db.functions.invoke('evidence-file', { body: { id: (await params).id } })
  if (error || !(data instanceof Blob)) return new Response('This file could not be opened.', { status: 403 })
  const type = response?.headers.get('x-file-type') ?? ''
  return new Response(data, {
    headers: {
      'Content-Type': ['application/pdf', 'image/jpeg', 'image/png'].includes(type) ? type : 'application/octet-stream',
      'Content-Disposition': 'inline',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
