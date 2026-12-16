'use client'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { setPasswordFromInvite } from '@/lib/actions'

export function InviteForm({ tokenHash, type }: { tokenHash: string; type: string }) {
  const [error, action, pending] = useActionState(setPasswordFromInvite, null)
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <label className="block text-sm font-medium">
        Choose a password (at least 10 characters)
        <input className="mt-1 h-11 w-full rounded-lg border px-3 text-base" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      <label className="block text-sm font-medium">
        Confirm password
        <input className="mt-1 h-11 w-full rounded-lg border px-3 text-base" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="h-11 w-full" disabled={pending}>{pending ? 'Saving…' : 'Set password and continue'}</Button>
    </form>
  )
}
