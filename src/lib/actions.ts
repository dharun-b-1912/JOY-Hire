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
  const result = await acceptInvite(String(form.get('token_hash')), String(form.get('password')))
  if (!result.ok) return result.message
  redirect('/dashboard')
}
