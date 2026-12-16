import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { card } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'

type Row = {
  id: string; amount: number; reason: string | null; at: string
  profiles: { full_name: string } | null
  placements: { id: string; code: string; employee_name: string; clients: { name: string } | null } | null
}

export default async function NegativeLedgerPage() {
  await requireRole('super_admin', 'management', 'accounts')
  const db = await createClient()
  const { data, error } = await db.from('ledger_entries')
    .select('id, amount, reason, at, profiles(full_name), placements(id, code, employee_name, clients(name))')
    .eq('kind', 'reversal').order('at', { ascending: false }).returns<Row[]>()
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Negative ledger</h1>
      {data.length === 0 && <p className="text-sm text-muted-foreground">No fees have been reversed.</p>}
      <ul className="space-y-2">
        {data.map((r) => (
          <li key={r.id}>
            <Link className={`${card} block space-y-1 hover:bg-muted/50`} href={`/placements/${r.placements?.id}`}>
              <p className="flex justify-between gap-4 text-sm font-medium">{r.placements?.employee_name}<span className="tabular-nums text-destructive">{inr(r.amount)}</span></p>
              <p className="text-xs text-muted-foreground">
                {r.placements?.code} · {r.placements?.clients?.name} · {new Date(r.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}{r.profiles ? ` · approved by ${r.profiles.full_name}` : ''}
              </p>
              {r.reason && <p className="text-xs text-muted-foreground">{r.reason}</p>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
