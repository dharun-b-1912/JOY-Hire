'use client'
import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { roleLabels, type AppRole } from '@/lib/roles'
import { createResetLink, inviteUser, updateUser, type FormResult } from './actions'

type Client = { id: string; name: string }
type User = { id: string; full_name: string; role: AppRole; client_id: string | null; is_active: boolean }

const field = 'h-11 w-full rounded-lg border bg-white px-3 text-base'

function RoleFields({ clients, role: initial, clientId }: { clients: Client[]; role: AppRole; clientId: string | null }) {
  const [role, setRole] = useState(initial)
  return (
    <>
      <select className={field} name="role" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as AppRole)}>
        {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      {role === 'client_hr' && (
        <select className={field} name="clientId" aria-label="Client company" defaultValue={clientId ?? ''} required>
          <option value="">Choose a client company</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
    </>
  )
}

export function InviteUserForm({ clients }: { clients: Client[] }) {
  const [result, action, pending] = useActionState(inviteUser, null)
  const [copied, setCopied] = useState(false)
  return (
    <form action={action} onSubmit={() => setCopied(false)} className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Invite someone</h2>
      <input className={field} name="fullName" placeholder="Full name" aria-label="Full name" required />
      <input className={field} name="email" type="email" placeholder="Email" aria-label="Email" required />
      <RoleFields clients={clients} role="recruiter" clientId={null} />
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result?.link && (
        <div className="space-y-2 rounded-lg bg-emerald-50 p-3 text-sm">
          <p>Send this link to them. It works once and expires.</p>
          <p className="break-all font-mono text-xs">{result.link}</p>
          <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(result.link!).then(() => setCopied(true))}>
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </div>
      )}
      <Button className="h-11" disabled={pending}>{pending ? 'Creating…' : 'Create invite link'}</Button>
    </form>
  )
}

export function UserRow({ user, clients }: { user: User; clients: Client[] }) {
  const [result, action, pending] = useActionState(updateUser, null)
  const [reset, setReset] = useState<FormResult>(null)
  return (
    <form action={action} className="space-y-3 rounded-xl border p-4">
      <input type="hidden" name="id" value={user.id} />
      <p className="font-medium">{user.full_name}</p>
      <RoleFields clients={clients} role={user.role} clientId={user.client_id} />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={user.is_active} className="size-5 accent-emerald-700" />
        Can sign in and see data
      </label>
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        <Button type="button" variant="ghost" className="h-11" onClick={async () => setReset(await createResetLink(user.id))}>Create password reset link</Button>
      </div>
      {reset?.error && <p role="alert" className="text-sm text-destructive">{reset.error}</p>}
      {reset?.link && (
        <div className="space-y-1 rounded-lg bg-emerald-50 p-3 text-sm">
          <p>Send this link to them. It works once and expires.</p>
          <p className="break-all font-mono text-xs">{reset.link}</p>
        </div>
      )}
    </form>
  )
}
