import { Button } from '@/components/ui/button'
import { describeActivity } from '@/lib/activity'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

type Entry = { at: string; who: string; table_name: string; action: string; was: string | null; status: string | null; label: string | null }

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  await requireRole('super_admin', 'management', 'hr_manager')
  const asked = (await searchParams).day ?? ''
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today()
  const { data, error } = await (await createClient()).rpc('activity', { p_day: day })
  if (error) throw new Error(error.message)
  const rows = data as Entry[]
  const people = new Map<string, number>()
  for (const r of rows) people.set(r.who, (people.get(r.who) ?? 0) + 1)
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Activity</h1>
      <form className="flex flex-wrap items-end gap-3">
        <label className={label}>Day<input className={input} type="date" name="day" defaultValue={day} max={today()} required /></label>
        <Button type="submit" variant="outline">Show</Button>
      </form>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing was recorded on this day.</p>}
      {people.size > 0 && (
        <p className="text-sm">{[...people].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name}: ${n}`).join(' · ')}</p>
      )}
      {rows.length === 500 && <p className="text-xs text-muted-foreground">Showing the latest 500.</p>}
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className={`${card} flex justify-between gap-3 !p-3 text-sm`}>
            <span><b>{r.who}</b> · {describeActivity(r)}{r.label && <span className="text-muted-foreground"> · {r.label}</span>}</span>
            <time className="shrink-0 text-muted-foreground" dateTime={r.at}>{new Date(r.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}</time>
          </li>
        ))}
      </ul>
    </div>
  )
}
