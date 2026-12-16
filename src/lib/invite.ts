import { createClient } from '@/lib/supabase/server'

type Result = { ok: true } | { ok: false; message: string }

export async function acceptInvite(tokenHash: string, password: string): Promise<Result> {
  if (password.length < 10) return { ok: false, message: 'Use a password of at least 10 characters.' }

  const { auth } = await createClient()
  const verified = await auth.verifyOtp({ type: 'invite', token_hash: tokenHash })
  if (verified.error)
    return { ok: false, message: 'This invite link has expired or was already used. Ask your admin for a new one.' }

  const updated = await auth.updateUser({ password })
  if (updated.error) {
    await auth.signOut()
    return { ok: false, message: 'That password was not accepted. Ask your admin for a new invite link and try a stronger one.' }
  }
  return { ok: true }
}
