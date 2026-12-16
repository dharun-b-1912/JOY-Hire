// Creates an invited user and their profile. Runs here because it needs the
// service key, which the Next.js app never holds.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1'
import { canIssueLink } from './decide.ts'

const url = Deno.env.get('SUPABASE_URL')!
const roles = ['super_admin', 'management', 'hr_manager', 'recruiter', 'accounts', 'client_hr']
const reply = (body: unknown, status = 200) => Response.json(body, { status })

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405)
  const authorization = req.headers.get('Authorization') ?? ''
  const token = authorization.replace(/^Bearer /, '')

  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const { data: who, error: whoError } = await caller.auth.getUser(token)
  if (whoError || !who.user) return reply({ error: 'Not signed in' }, 401)

  // The token's signature was checked by getUser above, so its aal claim can be read.
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
  const { data: me } = await caller.from('profiles').select('role, is_active').eq('id', who.user.id).maybeSingle()
  if (claims.aal !== 'aal2' || me?.role !== 'super_admin' || !me.is_active) {
    return reply({ error: 'Only a Super Admin can invite users' }, 403)
  }

  const body = await req.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : ''
  const role = body?.role
  const clientId = body?.clientId || null
  if (!email || !fullName || !roles.includes(role)) return reply({ error: 'Email, name and role are required' }, 400)
  if ((role === 'client_hr') !== Boolean(clientId)) return reply({ error: 'Choose a client for Client HR users only' }, 400)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'invite', email })
  if (linkError || !link.user) return reply({ error: linkError?.message ?? 'Could not create the invite' }, 400)

  const { data: existing } = await admin.from('profiles').select('id').eq('id', link.user.id).maybeSingle()
  if (!canIssueLink(Boolean(existing), link.user.email_confirmed_at)) return reply({ error: 'This person already has an account' }, 409)
  if (existing) return reply({ tokenHash: link.properties.hashed_token })

  // Inserted as the caller, so RLS applies and the audit log records who invited them.
  const { error: insertError } = await caller.from('profiles').insert({ id: link.user.id, full_name: fullName, role, client_id: clientId })
  if (insertError) {
    await admin.auth.admin.deleteUser(link.user.id)
    return reply({ error: insertError.message }, 400)
  }
  return reply({ tokenHash: link.properties.hashed_token })
})
