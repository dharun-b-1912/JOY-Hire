import { createClient } from '@/lib/supabase/server'

type Result = { ok: true } | { ok: false; message: string; retry?: true }

export async function acceptInvite(tokenHash: string, password: string): Promise<Result> {
  if (password.length < 10) return { ok: false, message: 'Use a password of at least 10 characters.' }

  const { auth } = await createClient()
  const verified = await auth.verifyOtp({ type: 'invite', token_hash: tokenHash })
  if (verified.error)
    return { ok: false, message: 'This invite link has expired or was already used. Ask your admin for a new one.' }

  const updated = await auth.updateUser({ password })
  if (updated.error) {
    // The link is already used up, so keep the session or they could never set a password.
    return { ok: false, retry: true, message: 'That password was not accepted. Try a different, stronger one.' }
  }
  return { ok: true }
}
