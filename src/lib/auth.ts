import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import type { AppRole } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'

export type Profile = { id: string; fullName: string; role: AppRole; clientId: string | null }

const needsMfa: AppRole[] = ['super_admin', 'management', 'accounts']

export const requireProfile = cache(async (): Promise<Profile> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect('/login')

  const { data: row, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, client_id, is_active')
    .eq('id', data.claims.sub)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!row || !row.is_active) redirect('/login?error=no-access')
  if (needsMfa.includes(row.role) && data.claims.aal !== 'aal2') redirect('/mfa')

  return { id: row.id, fullName: row.full_name, role: row.role, clientId: row.client_id }
})

export async function requireRole(...roles: AppRole[]): Promise<Profile> {
  const profile = await requireProfile()
  if (!roles.includes(profile.role)) notFound()
  return profile
}
