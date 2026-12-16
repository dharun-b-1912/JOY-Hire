import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card } from '@/lib/form'
import { loadReminders } from './load'

export default async function NotificationsPage() {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const reminders = await loadReminders(me.role)
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Notifications</h1>
      {reminders.length === 0 && <p className="text-sm text-muted-foreground">Nothing needs your attention today.</p>}
      {reminders.map((r, i) => (
        <Link key={i} href={r.href} className={`${card} flex min-h-11 items-center justify-between gap-3 !p-3 text-sm hover:bg-muted/50`}>
          <span>{r.title}</span>
          <span className={`shrink-0 text-xs ${r.overdue ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{r.overdue ? `Overdue since ${r.due}` : r.due}</span>
        </Link>
      ))}
    </div>
  )
}
