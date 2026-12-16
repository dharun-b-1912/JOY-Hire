'use server'
import { redirect } from 'next/navigation'
import { acceptInvite } from '@/lib/invite'
import { createClient } from '@/lib/supabase/server'

export async function signIn(_: string | null, form: FormData) {
  const { auth } = await createClient()
  const { error } = await auth.signInWithPassword({
    email: String(form.get('email')),
    password: String(form.get('password')),
  })
  if (error) return 'That email and password did not match.'
  redirect('/dashboard')
}

export async function signOut() {
  const { auth } = await createClient()
  await auth.signOut()
  redirect('/login')
}

export async function setPasswordFromInvite(_: string | null, form: FormData) {
  if (form.get('password') !== form.get('confirm')) return 'The two passwords do not match.'
  const type = form.get('type') === 'recovery' ? 'recovery' : 'invite'
  const result = await acceptInvite(String(form.get('token_hash')), String(form.get('password')), type)
  if (!result.ok) {
    if (result.retry) redirect('/set-password')
    return result.message
  }
  redirect('/dashboard')
}

export async function setPassword(_: string | null, form: FormData) {
  const password = String(form.get('password'))
  if (password.length < 10) return 'Use a password of at least 10 characters.'
  if (password !== form.get('confirm')) return 'The two passwords do not match.'
  const { auth } = await createClient()
  const { error } = await auth.updateUser({ password })
  if (error) return 'That password was not accepted. Try a different, stronger one.'
  redirect('/dashboard')
}
