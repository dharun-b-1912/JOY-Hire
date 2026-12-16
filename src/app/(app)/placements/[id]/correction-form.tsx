'use client'
import { useState } from 'react'
import { ActionForm } from '@/components/action-form'
import { card, input, label } from '@/lib/form'
import { inr } from '@/lib/money'
import { correctPlacement } from '../actions'

export function CorrectionForm({ id, joining, ctc, percent, fee, max }: { id: string; joining: string; ctc: number; percent: number; fee: number; max: string }) {
  const [typed, setTyped] = useState(String(ctc))
  // Preview only. The database computes the fee that is saved.
  const next = Number(typed) > 0 ? Math.round(Number(typed) * percent) / 100 : null
  return (
    <details className={card}>
      <summary className="min-h-8 cursor-pointer font-medium">Correct the joining date or CTC</summary>
      <ActionForm action={correctPlacement.bind(null, id)} submit="Save correction" className="mt-4 space-y-3">
        <label className={label}>Joining date<input className={input} name="joining_date" type="date" defaultValue={joining} max={max} required /></label>
        <label className={label}>Annual CTC (₹)<input className={input} name="annual_ctc" type="number" min="1" step="0.01" value={typed} onChange={(e) => setTyped(e.target.value)} required /></label>
        {next !== null && <p className="text-sm text-muted-foreground">Fee at {percent}%: {inr(fee)} now, {inr(next)} after saving.</p>}
        <label className={label}>What was wrong?<input className={input} name="reason" required /></label>
      </ActionForm>
    </details>
  )
}
