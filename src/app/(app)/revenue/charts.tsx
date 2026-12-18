import { card } from '@/lib/form'
import { inr } from '@/lib/money'

// Blue and orange from the validated default chart palette.
const series = [['fees', 'Fees', '#2a78d6'], ['reversed', 'Reversed', '#eb6834']] as const

export const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'short', year: '2-digit' })

export function Breakdown({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">{head.map((h) => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
            <tbody className="tabular-nums">
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  <th scope="row" className="p-3 text-left font-medium">{r[0]}</th>
                  {r.slice(1).map((v, j) => <td key={j} className="p-3">{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function MonthlyChart({ data }: { data: { month: string; fees: number; reversed: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.fees, d.reversed]))
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Last six months <span className="text-sm font-normal text-muted-foreground">by the date recorded</span></h2>
      <div className={`${card} space-y-3`}>
        <p className="flex gap-4 text-xs">
          {series.map(([k, t, color]) => <span key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: color }} />{t}</span>)}
        </p>
        <div className="flex h-40 items-end gap-3 border-b" aria-hidden>
          {data.map((d) => (
            <div key={d.month} className="flex h-full flex-1 items-end justify-center gap-0.5">
              {series.map(([k, t, color]) => (
                <div key={k} title={`${monthName(d.month)} · ${t} ${inr(d[k])}`} className="w-full max-w-6 rounded-t"
                  style={{ height: `${d[k] > 0 ? Math.max((100 * d[k]) / max, 2) : 0}%`, background: color }} />
              ))}
            </div>
          ))}
        </div>
        <div className="flex gap-3 text-center text-xs text-muted-foreground" aria-hidden>
          {data.map((d) => <span key={d.month} className="flex-1">{monthName(d.month)}</span>)}
        </div>
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-sm text-primary">See the figures</summary>
          <table className="w-full text-sm tabular-nums">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-medium">Month</th>{series.map(([k, t]) => <th key={k} className="py-1 font-medium">{t}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={d.month} className="border-t"><th scope="row" className="py-1 text-left font-medium">{monthName(d.month)}</th><td>{inr(d.fees)}</td><td>{inr(d.reversed)}</td></tr>)}</tbody>
          </table>
        </details>
      </div>
    </section>
  )
}
