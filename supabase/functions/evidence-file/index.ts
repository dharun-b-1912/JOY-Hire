// Returns a placement's evidence file to callers whose RLS lets them see its row. Nobody gets a Storage URL.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1'

const url = Deno.env.get('SUPABASE_URL')!
const reply = (error: string, status: number) => Response.json({ error }, { status })

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply('POST only', 405)
  const body = await req.json().catch(() => null)
  if (typeof body?.id !== 'string') return reply('id is required', 400)

  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  })
  const { data, error } = await caller.from('placement_evidence').select('path').eq('id', body.id).single()
  if (error || !data) return reply('Not allowed', 403)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const file = await admin.storage.from('evidence').download(data.path)
  if (file.error) return reply('File not found', 404)
  return new Response(file.data, { // functions-js parses image/* as text, so the real type travels in a header.
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Type': file.data.type, 'Cache-Control': 'no-store' } })
})
