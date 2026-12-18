import { Button } from '@/components/ui/button'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { statusLabels } from '../placements/labels'
import { reports } from './reports'

export default async function ReportsPage() {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'accounts')
  const db = await createClient()
  const clients = await db.from('clients').select('id, name').order('name')
  if (clients.error) throw new Error(clients.error.message)
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Reports</h1>
        <p className="mt-1 text-sm text-muted-foreground">Take each report as Excel, CSV, or a page to print or save as PDF. Every one is recorded with your name. Leave a filter empty to include everything.</p>
      </div>
      {/* One plain GET form: each button submits the same filters to its own report. */}
      <form className="space-y-6">
        <div className={`${card} grid gap-3 sm:grid-cols-2`}>
          <label className={label}>From<input className={input} type="date" name="from" /></label>
          <label className={label}>To<input className={input} type="date" name="to" /></label>
          <label className={label}>Client
            <select className={input} name="client" defaultValue="">
              <option value="">All clients</option>
              {clients.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={label}>Placement status
            <select className={input} name="status" defaultValue="">
              <option value="">Any status</option>
              {Object.entries(statusLabels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
        <ul className="space-y-2">
          {Object.entries(reports).filter(([, r]) => r.roles.includes(me.role)).map(([key, r]) => (
            <li key={key} className={`${card} flex flex-wrap items-center justify-between gap-3 !p-3 text-sm`}>
              <span><span className="font-medium">{r.label}</span><span className="block text-muted-foreground">{r.about}</span></span>
              <span className="flex shrink-0 gap-2">
                <Button variant="outline" className="h-11" formAction={`/reports/${key}`} name="format" value="xlsx" aria-label={`${r.label} as Excel`}>Excel</Button>
                <Button variant="outline" className="h-11" formAction={`/reports/${key}`} aria-label={`${r.label} as CSV`}>CSV</Button>
                <Button variant="outline" className="h-11" formAction={`/reports/${key}/print`} formTarget="_blank" aria-label={`Print ${r.label}`}>Print</Button>
              </span>
            </li>
          ))}
        </ul>
      </form>
    </div>
  )
}
