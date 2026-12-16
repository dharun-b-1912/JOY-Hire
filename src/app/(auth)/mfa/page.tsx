'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'

export default function MfaPage() {
  const [factorId, setFactorId] = useState<string>()
  const [qr, setQr] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const { mfa } = createClient().auth
    void (async () => {
      const list = await mfa.listFactors()
      if (list.error) return setError(list.error.message)
      const verified = list.data.totp[0]
      if (verified) return setFactorId(verified.id)
      // A half-finished earlier enrolment would block a new one.
      for (const f of list.data.all.filter((f) => f.status === 'unverified')) await mfa.unenroll({ factorId: f.id })
      const enrolled = await mfa.enroll({ factorType: 'totp' })
      if (enrolled.error) return setError(enrolled.error.message)
      setFactorId(enrolled.data.id)
      setQr(enrolled.data.totp.qr_code)
    })()
  }, [])

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!factorId) return
    setBusy(true)
    setError(undefined)
    const code = String(new FormData(e.currentTarget).get('code')).trim()
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId, code })
    if (error) {
      setError('That code was not accepted. Check the latest code in your app.')
      return setBusy(false)
    }
    window.location.assign('/dashboard')
  }

  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">{qr ? 'Set up two-step sign-in' : 'Enter your code'}</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        {qr ? 'Scan this with Google Authenticator or a similar app, then enter the 6-digit code.' : 'Open your authenticator app and enter the 6-digit code.'}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr && <img src={qr} alt="QR code for your authenticator app" className="mx-auto mb-4 size-48" />}
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          6-digit code
          <input className="mt-1 h-11 w-full rounded-lg border px-3 text-base tracking-widest" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="h-11 w-full" disabled={busy || !factorId}>{busy ? 'Checking…' : 'Continue'}</Button>
      </form>
    </>
  )
}
