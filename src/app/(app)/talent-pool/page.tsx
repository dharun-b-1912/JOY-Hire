import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { all } from '@/lib/all'
import { input } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { groups, searchPool, type PoolRow } from '@/lib/talent'
import { releaseCandidate } from './actions'
import { Person } from './person'

export default async function TalentPoolPage({ searchParams }: { searchParams: Promise<{ q?: string; group?: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const { q = '', group = '' } = await searchParams
  const held = group === 'held'
  const db = await createClient()
  const rows = searchPool(await all<PoolRow>((from, to) => db.rpc('talent_pool', { p_held: held }).range(from, to)), q)
  // shortlist on screen only; search narrows it down
  const shown = rows.filter((r) => held || !group || r.pool_group === group)
  const tabs = { '': 'Everyone free', ...groups, held: "Don't suggest" }
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Talent pool</h1>
        <p className="text-sm text-muted-foreground">People you already know who are not working at a client or on their way to one.</p>
      </div>
      <form className="space-y-2">
        {group && <input type="hidden" name="group" value={group} />}
        <input className={input} name="q" defaultValue={q} placeholder="Search by role, skill, qualification or district" aria-label="Search the talent pool" />
      </form>
      <nav className="flex flex-wrap gap-2" aria-label="Groups">
        {Object.entries(tabs).map(([key, title]) => (
          <Link key={key} href={{ query: { ...(q && { q }), ...(key && { group: key }) } }} aria-current={key === group ? 'page' : undefined}
            className={`flex min-h-11 items-center rounded-lg border px-3 text-sm ${key === group ? 'bg-primary text-primary-foreground' : 'hover:bg-emerald-50'}`}>
            {title}
          </Link>
        ))}
      </nav>
      {shown.length === 0 && <p className="text-sm text-muted-foreground">{q ? 'Nobody here matches that.' : 'Nobody here yet.'}</p>}
      <ul className="space-y-2">
        {shown.slice(0, 100).map((r) => (
          <Person key={r.id} row={r} canHold={!held && me.role !== 'management'}
            detail={[r.previous_designation ?? r.preferred_designation, r.qualification, r.skills.join(', '), r.district].filter(Boolean).join(' · ')}>
            {held && ['super_admin', 'hr_manager'].includes(me.role) && (
              <ActionForm action={releaseCandidate.bind(null, r.id)} submit="Suggest again" variant="outline" className="space-y-2">{null}</ActionForm>
            )}
          </Person>
        ))}
      </ul>
      {shown.length > 100 && <p className="text-sm text-muted-foreground">Showing 100 of {shown.length}. Search to narrow this down.</p>}
    </div>
  )
}
