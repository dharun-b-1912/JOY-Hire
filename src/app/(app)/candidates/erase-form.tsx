import { ActionForm } from '@/components/action-form'
import { card, input, label, type Result } from '@/lib/form'

/** The Super Admin's confirmation: type the code or number, because this cannot be undone. */
export function EraseForm({ action, ask, note }: { action: (prev: Result, f: FormData) => Promise<Result>; ask: string; note: string }) {
  return (
    <details className={card}>
      <summary className="min-h-11 cursor-pointer content-center font-medium text-destructive">Delete this person’s data</summary>
      <ActionForm action={action} submit="Delete for good" variant="outline" className="mt-3 space-y-3">
        <p className="text-sm">{note} This cannot be undone.</p>
        <label className={label}>{ask}<input className={input} name="confirm" autoComplete="off" required /></label>
      </ActionForm>
    </details>
  )
}
