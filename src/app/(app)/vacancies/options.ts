import { createClient } from '@/lib/supabase/server'

export async function vacancyOptions() {
  const db = await createClient()
  const [clients, branches, recruiters] = await Promise.all([
    db.from('clients').select('id, name').eq('is_active', true).order('name'),
    db.from('client_branches').select('id, name, client_id').eq('is_active', true).order('name'),
    db.from('profiles').select('id, full_name').eq('role', 'recruiter').eq('is_active', true).order('full_name'),
  ])
  return {
    clients: clients.data ?? [],
    branches: branches.data ?? [],
    recruiters: (recruiters.data ?? []).map((r) => ({ id: r.id, name: r.full_name })),
  }
}
