const schedule = [1, 3, 7, 15, 30, 45, 60, 75, 85, 90]

/** The days of the retention period on which the person is due a call. Always includes the last day. */
export function dueDays(totalDays: number, days: number[] = schedule) {
  return [...new Set([...days.filter((d) => d < totalDays), totalDays])]
}

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10)

/** The earliest call not yet done. `done` holds the days on which someone actually reached the person. */
export function nextDue(p: { joining_date: string; end_date: string }, done: number[], today: string, days?: number[]) {
  const total = Math.round((Date.parse(p.end_date) - Date.parse(p.joining_date)) / 86_400_000) + 1
  const day = dueDays(total, days).find((d) => !done.includes(d))
  if (day === undefined) return null
  const date = addDays(p.joining_date, day - 1)
  return { day, date, overdue: date < today }
}
