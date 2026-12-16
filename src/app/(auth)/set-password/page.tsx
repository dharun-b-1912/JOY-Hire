'use client'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { setPassword } from '@/lib/actions'

export default function SetPasswordPage() {
  const [error, action, pending] = useActionState(setPassword, null)
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Choose a password</h1>
      <p className="mb-4 text-sm text-muted-foreground">The previous password was not accepted. Try a different, stronger one.</p>
      <form action={action} className="space-y-4">
        <label className="block text-sm font-medium">
          Password (at least 10 characters)
          <input className="mt-1 h-11 w-full rounded-lg border px-3 text-base" name="password" type="password" autoComplete="new-password" minLength={10} required />
        </label>
        <label className="block text-sm font-medium">
        Confirm password
        <input className="mt-1 h-11 w-full rounded-lg border px-3 text-base" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="h-11 w-full" disabled={pending}>{pending ? 'Saving…' : 'Set password and continue'}</Button>
      </form>
    </>
  )
}
