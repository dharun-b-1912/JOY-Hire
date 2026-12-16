'use server'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { requireRole } from '@/lib/auth'
import type { AppRole } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'

export type FormResult = { link?: string; error?: string } | null

export async function inviteUser(_: FormResult, form: FormData): Promise<FormResult> {
  await requireRole('super_admin')
  const supabase = await createClient()
  const { data, error } = await supabase.functions.invoke('invite-user', {
    body: {
      email: form.get('email'),
      fullName: form.get('fullName'),
      role: form.get('role'),
      clientId: form.get('clientId') || null,
    },
  })
  if (error) {
    const detail = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null
    return { error: detail?.error ?? 'The invite could not be created. Try again.' }
  }
  revalidatePath('/settings/users')
  const h = await headers()
  return { link: `${h.get('origin')}/invite?token_hash=${encodeURIComponent(data.tokenHash)}` }
}

export async function updateUser(_: FormResult, form: FormData): Promise<FormResult> {
  await requireRole('super_admin')
  const role = String(form.get('role')) as AppRole
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .update({
      role,
      client_id: role === 'client_hr' ? form.get('clientId') || null : null,
      is_active: form.get('isActive') === 'on',
    })
    .eq('id', String(form.get('id')))
    .select('id')
  if (error) {
    if (error.code === '23514') return { error: 'Choose a client for a Client HR user.' }
    return { error: error.message }
  }
  if (!data.length) return { error: 'Nothing was changed. Refresh and try again.' }
  revalidatePath('/settings/users')
  return null
}

export async function createResetLink(userId: string): Promise<FormResult> {
  await requireRole('super_admin')
  const supabase = await createClient()
  const { data, error } = await supabase.functions.invoke('reset-link', { body: { userId } })
  if (error) {
    const detail = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null
    return { error: detail?.error ?? 'The reset link could not be created. Try again.' }
  }
  const h = await headers()
  return { link: `${h.get('origin')}/invite?type=recovery&token_hash=${encodeURIComponent(data.tokenHash)}` }
}
