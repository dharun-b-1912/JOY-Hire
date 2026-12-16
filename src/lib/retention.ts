type Placement = { status: string; joining_date: string; end_date: string | null; last_working_date?: string | null }

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** Where an approved placement stands in its retention period. Dates are YYYY-MM-DD in India. */
export function retentionState(p: Placement, today: string) {
  const end = p.end_date!
  const asOf = p.last_working_date && p.last_working_date < today ? p.last_working_date : today
  const total = days(p.joining_date, end) + 1
  const day = Math.min(Math.max(days(p.joining_date, asOf) + 1, 0), total)
  const remaining = p.status === 'left_early' ? total - day : Math.max(days(asOf, end), 0)
  const label = p.status !== 'live' ? p.status
    : today > end ? 'confirmation_pending'
    : remaining <= 7 ? 'ending_soon' : 'live'
  return { label, day, remaining }
}
