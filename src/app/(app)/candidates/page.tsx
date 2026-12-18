import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card, input } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

export default async function CandidatesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  // Characters with a meaning in PostgREST filter syntax are dropped from the search.
  const q = ((await searchParams).q ?? '').replace(/[,()%*\\"]/g, '').trim()
  const db = await createClient()
  let query = db.from('candidates').select('id, code, full_name, mobile, qualification').is('erased_at', null).order('created_at', { ascending: false }).limit(50)
  if (q) query = query.or(`full_name.ilike.%${q}%,mobile.ilike.%${q}%,code.ilike.%${q}%`)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Candidates & KYC</h1>
        {me.role !== 'management' && (
          <Link href="/candidates/new" className="flex h-11 shrink-0 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Register</Link>
        )}
      </div>
      <form><input className={input} name="q" defaultValue={q} placeholder="Search by name, mobile or ID" aria-label="Search candidates" /></form>
      {data.length === 0 && <p className="text-sm text-muted-foreground">{q ? 'No candidate matches that.' : 'No candidates yet.'}</p>}
      <ul className="space-y-2">
        {data.map((c) => (
          <li key={c.id}>
            <Link href={`/candidates/${c.id}`} className={`${card} block hover:bg-emerald-50`}>
              <span className="font-medium">{c.full_name}</span>
              <span className="block text-xs text-muted-foreground">{c.code} · {c.mobile}{c.qualification ? ` · ${c.qualification}` : ''}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
