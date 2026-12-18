import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { InviteUserForm, UserRow } from './forms'

export default async function UsersPage() {
  await requireRole('super_admin')
  const supabase = await createClient()
  const [users, clients] = await Promise.all([
    supabase.from('profiles').select('id, full_name, role, client_id, is_active').order('full_name'),
    supabase.from('clients').select('id, name').order('name'),
  ])
  if (users.error) throw new Error(users.error.message)
  if (clients.error) throw new Error(clients.error.message)
  return (
    <div className="max-w-xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Users</h1>
        <span className="flex gap-4"><Link className="text-sm text-primary underline" href="/settings/defaults">Defaults</Link><Link className="text-sm text-primary underline" href="/settings/billing">Billing details</Link><Link className="text-sm text-primary underline" href="/settings/audit">Audit log</Link></span>
      </div>
      <InviteUserForm clients={clients.data} />
      {users.data.map((u) => <UserRow key={`${u.id}-${u.role}-${u.client_id}-${u.is_active}`} user={u} clients={clients.data} />)}
    </div>
  )
}
