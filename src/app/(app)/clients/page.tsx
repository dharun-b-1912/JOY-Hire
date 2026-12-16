import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, input } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const q = (await searchParams).q?.trim() ?? ''
  const db = await createClient()
  let query = db.from('clients').select('id, code, name, industry, is_active').order('name')
  if (q) query = query.ilike('name', `%${q}%`)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Clients</h1>
        {['super_admin', 'hr_manager'].includes(me.role) && (
          <Link href="/clients/new" className="flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Add client</Link>
        )}
      </div>
      <form><input className={input} name="q" defaultValue={q} placeholder="Search by company name" aria-label="Search clients" /></form>
      {data.length === 0 && <p className="text-sm text-muted-foreground">{q ? 'No client matches that name.' : 'No clients yet.'}</p>}
      <ul className="space-y-2">
        {data.map((c) => (
          <li key={c.id}>
            <Link href={`/clients/${c.id}`} className={`${card} flex items-center justify-between hover:bg-emerald-50`}>
              <span><span className="font-medium">{c.name}</span><span className="block text-xs text-muted-foreground">{c.code}{c.industry ? ` · ${c.industry}` : ''}</span></span>
              {!c.is_active && <span className="text-xs text-muted-foreground">Inactive</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
