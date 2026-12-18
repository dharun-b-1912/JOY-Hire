import { ActionForm } from '@/components/action-form'
import { all } from '@/lib/all'
import { requireRole } from '@/lib/auth'
import { profitByMonth } from '@/lib/dashboards'
import { card, input, label, today } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { monthName } from '../revenue/charts'
import { addCost, removeCost } from './actions'

type Cost = { id: string; spent_on: string; category: string; amount: number; note: string | null }

export default async function CostsPage() {
  const me = await requireRole('super_admin', 'management', 'accounts')
  const canEdit = me.role !== 'management'
  const db = await createClient()
  const [costs, ledger] = await Promise.all([
    all<Cost>((a, b) => db.from('costs').select('id, spent_on, category, amount, note').order('spent_on', { ascending: false }).order('id').range(a, b)),
    all<{ kind: string; amount: number; at: string }>((a, b) => db.from('ledger_entries').select('kind, amount, at').order('at').order('id').range(a, b)),
  ])
  const months = profitByMonth(ledger, costs).reverse()
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Costs & profit</h1>
        <p className="mt-1 text-sm text-muted-foreground">Consulting fees (without GST) in the month they were recorded, less the costs you enter here.</p>
      </div>
      {canEdit && (
        <ActionForm key={costs.length} action={addCost} submit="Add cost" className={`${card} grid gap-3 sm:grid-cols-2`}>
          <label className={label}>Date<input className={input} type="date" name="spent_on" defaultValue={today()} required /></label>
          <label className={label}>Amount (₹)<input className={input} type="number" name="amount" step="0.01" min="0.01" required /></label>
          <label className={label}>Type<input className={input} name="category" list="cost-types" maxLength={100} required /></label>
          <label className={label}>Note (optional)<input className={input} name="note" maxLength={500} /></label>
          <datalist id="cost-types">{['Salary', 'Rent', 'Phone and internet', 'Travel', 'Advertising', 'Software', 'Other'].map((c) => <option key={c} value={c} />)}</datalist>
        </ActionForm>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Profit by month</h2>
        {months.length === 0 && <p className="text-sm text-muted-foreground">No fees or costs yet.</p>}
        {months.length > 0 && (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground">{['Month', 'Fees', 'Costs', 'Profit'].map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="tabular-nums">
                {months.map((m) => (
                  <tr key={m.month} className="border-t">
                    <th scope="row" className="p-3 text-left font-medium">{monthName(m.month)}</th>
                    <td className="p-3">{inr(m.fees)}</td><td className="p-3">{inr(m.costs)}</td>
                    <td className={`p-3 ${m.profit < 0 ? 'text-destructive' : ''}`}>{inr(m.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Costs entered</h2>
        {costs.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
        {costs.slice(0, 50).map((c) => (
          <div key={c.id} className={`${card} !p-3 text-sm`}>
            <p className="flex justify-between gap-3"><span className="font-medium">{c.category} <span className="font-normal text-muted-foreground">· {c.spent_on}{c.note ? ` · ${c.note}` : ''}</span></span><span className="shrink-0 tabular-nums">{inr(c.amount)}</span></p>
            {canEdit && (
              <details>
                <summary className="min-h-11 cursor-pointer content-center text-primary">Remove</summary>
                <ActionForm action={removeCost.bind(null, c.id)} submit="Yes, remove this cost" variant="outline"><p className="text-muted-foreground">This cannot be undone.</p></ActionForm>
              </details>
            )}
          </div>
        ))}
        {costs.length > 50 && <p className="text-xs text-muted-foreground">Showing the latest 50 of {costs.length}. The profit report has every month.</p>}
      </section>
    </div>
  )
}
