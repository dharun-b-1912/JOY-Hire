import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const db = await createClient()
  const { data, error } = await db.functions.invoke('kyc-file', { body: { id: (await params).id } })
  if (error || !(data instanceof Blob)) return new Response('This document could not be opened.', { status: 403 })
  return new Response(data, {
    headers: {
      'Content-Type': data.type,
      'Content-Disposition': 'inline',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
