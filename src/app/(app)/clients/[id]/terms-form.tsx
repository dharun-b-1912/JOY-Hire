'use client'
import { useState } from 'react'
import { ActionForm } from '@/components/action-form'
import { input, label, type Result } from '@/lib/form'

type Row = { scope: string; match: string; fee_percent: string; retention_days: string }
type Defaults = { effective_from: string; fee_percent: string; retention_days: string; replacement_policy: string; replacement_deadline_days: string; credit_days: string; gst_applicable: boolean; overrides: Row[] }

export function TermsForm({ action, defaults, branches }: {
  action: (prev: Result, form: FormData) => Promise<Result>
  defaults: Defaults
  branches: { id: string; name: string }[]
}) {
  const [rows, setRows] = useState<Row[]>(defaults.overrides)
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <ActionForm action={action} submit="Save as new terms">
      <input type="hidden" name="overrides" value={JSON.stringify(rows)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Fee % of annual CTC<input className={input} name="fee_percent" type="number" step="0.001" min="0" max="100" defaultValue={defaults.fee_percent} required /></label>
        <label className={label}>Retention period (days)<input className={input} name="retention_days" type="number" min="1" defaultValue={defaults.retention_days} required /></label>
        <label className={label}>Applies from<input className={input} name="effective_from" type="date" defaultValue={defaults.effective_from} required /></label>
        <label className={label}>Applies until (optional)<input className={input} name="effective_to" type="date" /></label>
        <label className={label}>Replacement policy
          <select className={input} name="replacement_policy" defaultValue={defaults.replacement_policy}>
            <option value="">Not decided</option>
            <option value="A">A: within the original period</option>
            <option value="B">B: fresh period for each replacement</option>
            <option value="C">C: add up days served</option>
          </select>
        </label>
        <label className={label}>Replacement deadline (days)<input className={input} name="replacement_deadline_days" type="number" min="1" defaultValue={defaults.replacement_deadline_days} /></label>
        <label className={label}>Payment credit period (days)<input className={input} name="credit_days" type="number" min="0" defaultValue={defaults.credit_days} /></label>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm"><input type="checkbox" name="gst_applicable" defaultChecked={defaults.gst_applicable} className="size-5 accent-emerald-700" />GST applies</label>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Exceptions</legend>
        <p className="text-xs text-muted-foreground">Different terms for a department, branch or job category. Leave a box empty to use the value above.</p>
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-lg bg-emerald-50 p-3 sm:grid-cols-2">
            <select className={input} aria-label="Exception for" value={r.scope} onChange={(e) => set(i, { scope: e.target.value, match: '' })}>
              <option value="department">Department</option>
              <option value="branch">Branch</option>
              <option value="job_category">Job category</option>
            </select>
            {r.scope === 'branch' ? (
              <select className={input} aria-label="Branch" value={r.match} onChange={(e) => set(i, { match: e.target.value })}>
                <option value="">Choose a branch</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            ) : (
              <input className={input} aria-label="Name" placeholder={r.scope === 'department' ? 'e.g. HR' : 'e.g. Skilled'} value={r.match} onChange={(e) => set(i, { match: e.target.value })} />
            )}
            <input className={input} aria-label="Fee %" placeholder="Fee %" type="number" step="0.001" min="0" max="100" value={r.fee_percent} onChange={(e) => set(i, { fee_percent: e.target.value })} />
            <input className={input} aria-label="Retention days" placeholder="Retention days" type="number" min="1" value={r.retention_days} onChange={(e) => set(i, { retention_days: e.target.value })} />
            <button type="button" className="min-h-11 text-left text-sm text-destructive underline" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove exception</button>
          </div>
        ))}
        <button type="button" className="min-h-11 text-sm text-primary underline" onClick={() => setRows([...rows, { scope: 'department', match: '', fee_percent: '', retention_days: '' }])}>Add an exception</button>
      </fieldset>
    </ActionForm>
  )
}
