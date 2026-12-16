// Gives a Super Admin a one-time password reset link for a member of staff.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1'

const url = Deno.env.get('SUPABASE_URL')!
const reply = (body: unknown, status = 200) => Response.json(body, { status })

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405)
  const authorization = req.headers.get('Authorization') ?? ''
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const { data: who, error: whoError } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
  if (whoError || !who.user) return reply({ error: 'Not signed in' }, 401)

  const { data: me } = await caller.from('profiles').select('role, is_active').eq('id', who.user.id).maybeSingle()
  if (me?.role !== 'super_admin' || !me.is_active) return reply({ error: 'Only a Super Admin can create reset links' }, 403)

  const body = await req.json().catch(() => null)
  if (typeof body?.userId !== 'string') return reply({ error: 'userId is required' }, 400)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: target, error: targetError } = await admin.auth.admin.getUserById(body.userId)
  if (targetError || !target.user?.email) return reply({ error: 'User not found' }, 404)
  if (!target.user.email_confirmed_at) return reply({ error: 'This person has not accepted their invite yet. Invite them again instead.' }, 409)

  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.user.email })
  if (error) return reply({ error: error.message }, 400)
  return reply({ tokenHash: link.properties.hashed_token })
})
