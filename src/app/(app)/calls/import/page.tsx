import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { ImportForm } from './form'

export default async function ImportLeadsPage() {
  const me = await requireRole('super_admin', 'hr_manager', 'recruiter')
  let recruiters: { id: string; full_name: string }[] | null = null
  if (me.role !== 'recruiter') {
    const { data, error } = await (await createClient()).from('profiles').select('id, full_name').eq('role', 'recruiter').eq('is_active', true).order('full_name')
    if (error) throw new Error(error.message)
    recruiters = data
  }
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link href="/calls" className="text-sm text-primary underline">Call queue</Link>
        <h1 className="mt-1 text-2xl font-semibold">Import people to call</h1>
        <p className="mt-2 text-sm text-muted-foreground">An Excel (.xlsx) or CSV file. The first row must have the headings <b>Name</b> and <b>Phone</b>. You can also have Job Role, Location, Language and Source. A number that is already in the call queue is skipped.</p>
      </div>
      <ImportForm recruiters={recruiters} />
    </div>
  )
}
