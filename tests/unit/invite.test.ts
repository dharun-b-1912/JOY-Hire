import { beforeEach, expect, test, vi } from 'vitest'

const auth = { verifyOtp: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth }) }))

import { acceptInvite } from '@/lib/invite'

beforeEach(() => {
  vi.resetAllMocks()
  auth.verifyOtp.mockResolvedValue({ error: null })
  auth.updateUser.mockResolvedValue({ error: null })
})

test('expired or reused link: clear message, password untouched', async () => {
  auth.verifyOtp.mockResolvedValue({ error: { code: 'otp_expired' } })
  expect(await acceptInvite('t', 'long-enough-pw')).toEqual({
    ok: false,
    message: 'This invite link has expired or was already used. Ask your admin for a new one.',
  })
  expect(auth.updateUser).not.toHaveBeenCalled()
})

test('short password is rejected before the link is used up', async () => {
  expect((await acceptInvite('t', 'short')).ok).toBe(false)
  expect(auth.verifyOtp).not.toHaveBeenCalled()
})

test('password rejected by Supabase: no half-made session is left behind', async () => {
  auth.updateUser.mockResolvedValue({ error: { code: 'weak_password' } })
  expect((await acceptInvite('t', 'long-enough-pw')).ok).toBe(false)
  expect(auth.signOut).toHaveBeenCalled()
})

test('valid link and password', async () => {
  expect(await acceptInvite('t', 'long-enough-pw')).toEqual({ ok: true })
  expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'invite', token_hash: 't' })
  expect(auth.updateUser).toHaveBeenCalledWith({ password: 'long-enough-pw' })
})
