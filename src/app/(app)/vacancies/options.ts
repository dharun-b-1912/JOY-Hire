import { createClient } from '@/lib/supabase/server'

export async function vacancyOptions() {
  const db = await createClient()
  const [clients, branches, recruiters] = await Promise.all([
    db.from('clients').select('id, name, is_active').order('name'),
    db.from('client_branches').select('id, name, client_id, is_active').order('name'),
    db.from('profiles').select('id, full_name, is_active').eq('role', 'recruiter').order('full_name'),
  ])
  return {
    clients: clients.data ?? [],
    branches: branches.data ?? [],
    recruiters: (recruiters.data ?? []).map((r) => ({ id: r.id, name: r.full_name, is_active: r.is_active })),
  }
}
