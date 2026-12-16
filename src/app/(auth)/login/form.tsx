'use client'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { signIn } from '@/lib/actions'

const input = 'mt-1 h-11 w-full rounded-lg border px-3 text-base'

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null)
  return (
    <form action={action} className="space-y-4">
      <label className="block text-sm font-medium">
        Email
        <input className={input} name="email" type="email" autoComplete="username" required />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input className={input} name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="h-11 w-full" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  )
}
