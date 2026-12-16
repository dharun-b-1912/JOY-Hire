'use client'
import { startTransition, useActionState, useEffect, useRef } from 'react'
import Link from "next/link"
import { Button } from '@/components/ui/button'
import type { Result } from '@/lib/form'

/** A form bound to a server action. Keeps what was typed when the action returns an error. */
export function ActionForm({ action, submit, variant, className, children }: {
  action: (prev: Result, form: FormData) => Promise<Result>
  submit: string
  variant?: 'default' | 'outline'
  className?: string
  children: React.ReactNode
}) {
  const [result, dispatch, pending] = useActionState(action, null)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (result?.ok) ref.current?.reset()
  }, [result])
  return (
    <form
      ref={ref}
      className={className ?? 'space-y-4'}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        startTransition(() => dispatch(data))
      }}
    >
      {children}
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result?.link && <Link className="block text-sm text-primary underline" href={result.link.href}>{result.link.label}</Link>}
      {result?.message && <p role="status" className="text-sm text-primary">{result.message}</p>}
      <Button variant={variant} className="h-11" disabled={pending}>{pending ? 'Saving…' : submit}</Button>
    </form>
  )
}
