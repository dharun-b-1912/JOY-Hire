import { Button } from '@/components/ui/button'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'

type Row = {
  recruiter_id: string; name: string; joinings: number; live: number; completed: number; left_early: number
  retention_percent: number | null; secured: number; reversed: number; net: number
}

type Activity = {
  recruiter_id: string; name: string; registered: number; interviews: number; selections: number
  replacements_open: number; replacements_joined: number; replacement_days: number | null
}

const date = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(v!)) ? v! : null)

export default async function RecruiterPerformancePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireRole('super_admin', 'management', 'hr_manager')
  const q = await searchParams
  const from = date(q.from), to = date(q.to)
  const db = await createClient()
  const [results, activity, defaults] = await Promise.all([
    db.rpc('recruiter_performance', { p_from: from, p_to: to }),
    db.rpc('recruiter_activity', { p_from: from, p_to: to }),
    db.from('app_defaults').select('incentive_percent').single(),
  ])
  for (const x of [results, activity, defaults]) if (x.error) throw new Error(x.error.message)
  const share = Number(defaults.data!.incentive_percent)
  const done = new Map((results.data as Row[]).map((x) => [x.recruiter_id, x]))
  const rows = (activity.data as Activity[]).map((a) => ({
    ...a, ...(done.get(a.recruiter_id) ?? { joinings: 0, live: 0, completed: 0, left_early: 0, retention_percent: null, secured: 0, reversed: 0, net: 0 }),
  }))
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Recruiter performance</h1>
        <p className="mt-1 text-sm text-muted-foreground">Candidates, interviews and selections are counted for the recruiter who owns the candidate, by the date each happened. Placements and fees are by joining date, without free replacements. Retention % counts only people who have either completed or left early. Replacements owed are all open ones.</p>
      </div>
      <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className={label}>Joined from<input className={input} type="date" name="from" defaultValue={from ?? ''} /></label>
        <label className={label}>Joined up to<input className={input} type="date" name="to" defaultValue={to ?? ''} /></label>
        <Button variant="outline" className="h-11">Filter</Button>
      </form>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No recruiters yet.</p>}
      {rows.map((r) => (
        <section key={r.recruiter_id} className={`${card} space-y-3`}>
          <h2 className="flex justify-between gap-4 font-semibold">{r.name}<span className="font-normal">{r.retention_percent === null ? 'No result yet' : `${r.retention_percent}% retained`}</span></h2>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {([['Registered', r.registered], ['Interviews', r.interviews], ['Selected', r.selections], ['Joinings', r.joinings], ['Under guarantee', r.live], ['Completed', r.completed], ['Left early', r.left_early], ['Replacements owed', r.replacements_open], ['Replacements joined', r.replacements_joined], ['Days to replace (average)', r.replacement_days ?? '—'], ['Secured', inr(r.secured)], ['Reversed', inr(r.reversed)], ['Net fees', inr(r.net)], ...(share ? [[`Incentive (${share}% of secured)`, inr((Number(r.secured) * share) / 100)] as const] : [])] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 font-medium tabular-nums">{v}</dd></div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
