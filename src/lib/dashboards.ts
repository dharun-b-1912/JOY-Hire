/** The dashboard figures, worked out from rows the caller's own access rules already allowed. */
export type MoneyRow = {
  kind: string; amount: number; at: string
  placements: { client_id: string; status: string; end_date: string | null; clients: { name: string } | null }
}

export function lastMonths(today: string, n: number) {
  const [y, m] = today.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - n + i, 1)).toISOString().slice(0, 7))
}

const indiaMonth = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7)
// Same meaning as revenue_summary: 'secured' only marks a fee as safe, so adding it would count the money twice.
const fee = (r: MoneyRow) => (r.kind === 'fee' || r.kind === 'correction' ? Number(r.amount) : 0)
const reversal = (r: MoneyRow) => (r.kind === 'reversal' ? -Number(r.amount) : 0)

export function monthlyMoney(rows: MoneyRow[], months: string[]) {
  const out = months.map((month) => ({ month, fees: 0, reversed: 0 }))
  for (const r of rows) {
    const m = out[months.indexOf(indiaMonth(r.at))]
    if (!m) continue
    m.fees += fee(r)
    m.reversed += reversal(r)
  }
  return out
}

export function byClient(rows: MoneyRow[]) {
  const by = new Map<string, { name: string; fees: number; reversed: number; net: number }>()
  for (const r of rows) {
    const c = by.get(r.placements.client_id) ?? { name: r.placements.clients?.name ?? 'Unknown client', fees: 0, reversed: 0, net: 0 }
    c.fees += fee(r)
    c.reversed += reversal(r)
    if (r.kind !== 'secured') c.net += Number(r.amount)
    by.set(r.placements.client_id, c)
  }
  return [...by.values()].sort((a, b) => b.net - a.net)
}

export function toBeSecured(rows: MoneyRow[]) {
  const by = new Map<string, number>()
  for (const r of rows) {
    if (r.placements.status !== 'live' || !r.placements.end_date || !fee(r)) continue
    const month = r.placements.end_date.slice(0, 7)
    by.set(month, (by.get(month) ?? 0) + fee(r))
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount]) => ({ month, amount }))
}

export function clientRetention(rows: { client_id: string; status: string; attempt: number; clients: { name: string } | null }[]) {
  const by = new Map<string, { name: string; live: number; completed: number; left_early: number }>()
  for (const p of rows) {
    if (p.attempt !== 0) continue
    if (p.status !== 'live' && p.status !== 'completed' && p.status !== 'left_early') continue
    const row = by.get(p.client_id) ?? { name: p.clients?.name ?? '', live: 0, completed: 0, left_early: 0 }
    row[p.status]++
    by.set(p.client_id, row)
  }
  return [...by.values()].map(({ name, live, completed, left_early }) => ({
    name, joinings: live + completed + left_early, live, completed, left_early,
    percent: completed + left_early ? Math.round((100 * completed) / (completed + left_early)) : null,
  }))
}

type Vacancy = { id: string; status: string; headcount: number; department: string; designation: string; priority: string; recruiter_id: string | null; clients: { name: string } | null }

export function vacancyFill<V extends Vacancy>(vacancies: V[], placements: { vacancy_id: string; status: string; last_working_date: string | null }[]) {
  const there = new Map<string, number>()
  for (const p of placements) {
    if ((p.status === 'live' || p.status === 'completed') && !p.last_working_date) there.set(p.vacancy_id, (there.get(p.vacancy_id) ?? 0) + 1)
  }
  const rows = vacancies.filter((v) => v.status !== 'cancelled').map((v) => {
    const filled = Math.min(there.get(v.id) ?? 0, v.headcount)
    // Only an open vacancy is still being hired for.
    return { ...v, filled, left: v.status === 'open' ? v.headcount - filled : 0 }
  })
  const departments = new Map<string, { name: string; positions: number; filled: number; toFill: number }>()
  for (const v of rows) {
    const name = `${v.clients?.name ?? 'Unknown client'} · ${v.department}`
    const d = departments.get(name) ?? { name, positions: 0, filled: 0, toFill: 0 }
    d.positions += v.headcount
    d.filled += v.filled
    d.toFill += v.left
    departments.set(name, d)
  }
  const positions = rows.reduce((n, v) => n + v.headcount, 0)
  const filled = rows.reduce((n, v) => n + v.filled, 0)
  return {
    positions, filled,
    toFill: rows.reduce((n, v) => n + v.left, 0),
    percent: positions ? Math.round((100 * filled) / positions) : null,
    departments: [...departments.values()].sort((a, b) => a.name.localeCompare(b.name)),
    open: rows.filter((v) => v.left > 0),
  }
}

export function stageCounts(applications: { vacancy_id: string; stage: string }[], stages: string[]) {
  const by = new Map<string, number>()
  for (const a of applications) by.set(`${a.vacancy_id} ${a.stage}`, (by.get(`${a.vacancy_id} ${a.stage}`) ?? 0) + 1)
  return (vacancy: string) => stages.map((s) => by.get(`${vacancy} ${s}`) ?? 0)
}

export function monthlySummary(rows: { joining_date: string; status: string; attempt: number }[]) {
  const by = new Map<string, { month: string; joinings: number; live: number; completed: number; left_early: number }>()
  for (const p of rows) {
    if (p.attempt !== 0) continue
    if (p.status !== 'live' && p.status !== 'completed' && p.status !== 'left_early') continue
    const month = p.joining_date.slice(0, 7)
    const row = by.get(month) ?? { month, joinings: 0, live: 0, completed: 0, left_early: 0 }
    row.joinings++
    row[p.status]++
    by.set(month, row)
  }
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function documentCounts(documents: { candidate_id: string; status: string }[]) {
  const by = new Map<string, { verified: number; waiting: number; rejected: number }>()
  for (const d of documents) {
    const row = by.get(d.candidate_id) ?? { verified: 0, waiting: 0, rejected: 0 }
    row[d.status === 'verified' ? 'verified' : d.status === 'rejected' || d.status === 'resubmission_required' ? 'rejected' : 'waiting']++
    by.set(d.candidate_id, row)
  }
  return (candidate: string) => by.get(candidate) ?? { verified: 0, waiting: 0, rejected: 0 }
}

/** Fees earned less costs, per month. Fees count in the month recorded, without 'secured' (same money twice). */
export function profitByMonth(ledger: { kind: string; amount: number; at: string }[], costs: { spent_on: string; amount: number }[]) {
  const by = new Map<string, { month: string; fees: number; costs: number; profit: number }>()
  const row = (month: string) => by.get(month) ?? by.set(month, { month, fees: 0, costs: 0, profit: 0 }).get(month)!
  for (const l of ledger) if (l.kind !== 'secured') row(indiaMonth(l.at)).fees += Number(l.amount)
  for (const c of costs) row(c.spent_on.slice(0, 7)).costs += Number(c.amount)
  for (const m of by.values()) m.profit = Math.round((m.fees - m.costs) * 100) / 100
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month))
}
