type Attempt = { joining_date: string; last_working_date: string | null; status?: string; end_date?: string | null }

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** Days served and days the seat stood empty across a replacement chain, up to and including today. */
export function chainDays(attempts: Attempt[], retentionDays: number, today: string) {
  const sorted = [...attempts].sort((a, b) => a.joining_date.localeCompare(b.joining_date))
  let served = 0, vacant = 0, previous: string | null = null
  for (const a of sorted) {
    const stop = a.status === 'completed' ? a.end_date : a.last_working_date
    const last = stop && stop < today ? stop : today
    if (previous) vacant += Math.max(days(previous, a.joining_date) - 1, 0)
    served += Math.max(days(a.joining_date, last) + 1, 0)
    previous = last
  }
  // A completed guarantee ends the chain: nothing after it is an empty seat.
  if (previous && sorted.at(-1)!.status !== 'completed') vacant += Math.max(days(previous, today), 0)
  return { served, vacant, remaining: Math.max(retentionDays - served, 0) }
}
