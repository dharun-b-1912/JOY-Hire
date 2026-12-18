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

type Logged = { day: number; outcome: string; at: string; next_date?: string | null }

/** The next call: the date asked for on the latest follow-up, never past the last day, else the schedule. */
export function nextCall(p: { joining_date: string; end_date: string }, logged: Logged[], today: string, days?: number[]) {
  const due = nextDue(p, logged.filter((f) => f.outcome !== 'no_answer').map((f) => f.day), today, days)
  const asked = logged.reduce<Logged | null>((a, f) => (!a || f.at > a.at ? f : a), null)?.next_date
  if (!asked) return due
  const date = asked < p.end_date ? asked : p.end_date
  const day = Math.round((Date.parse(date) - Date.parse(p.joining_date)) / 86_400_000) + 1
  return { day, date, overdue: date < today }
}
