import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { card, input, label } from '@/lib/form'
import { poolLine, type PoolRow } from '@/lib/talent'
import { holdCandidate } from './actions'

/** One person in the pool or in a vacancy's matches. */
export function Person({ row, detail, canHold, children }: { row: PoolRow; detail: string; canHold: boolean; children?: React.ReactNode }) {
  return (
    <li className={`${card} space-y-1`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Link className="font-medium underline" href={`/candidates/${row.id}`}>{row.full_name}</Link>
        <a className="text-sm text-primary" href={`tel:+91${row.mobile}`}>{row.mobile}</a>
      </div>
      <p className="text-sm">{row.hold_reason ? `Don't suggest: ${row.hold_reason}` : poolLine(row)}</p>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      {children}
      {canHold && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-xs text-primary">Don&apos;t suggest</summary>
          <ActionForm action={holdCandidate.bind(null, row.id)} submit="Stop suggesting" variant="outline" className="space-y-3 pt-1">
            <label className={label}>Why?<input className={input} name="reason" placeholder="Absconded, asked not to be called…" maxLength={500} required /></label>
          </ActionForm>
        </details>
      )}
    </li>
  )
}
