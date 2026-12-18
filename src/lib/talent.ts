export type PoolRow = {
  id: string; code: string; full_name: string; mobile: string
  qualification: string | null; specialization: string | null; skills: string[]; district: string | null
  preferred_designation: string | null; previous_designation: string | null; expected_salary: number | null
  pool_group: 'left' | 'not_selected' | 'in_process' | 'never'
  stage: string | null; since: string | null; client: string | null; hold_reason: string | null
}

type Vacancy = { designation: string; job_category: string | null; description: string | null; qualification: string | null; salary_max: number | null }

export const groups = { left: 'Left a job', not_selected: 'Not selected', in_process: 'Being considered', never: 'Never put forward' }

// Words too common in job titles to make two roles alike.
const generic = new Set(['operator', 'executive', 'assistant', 'senior', 'junior', 'engineer', 'technician', 'manager', 'trainee', 'helper', 'officer', 'staff', 'and', 'the', 'for'])
const words = (s: string | null): string[] =>(s ?? '').toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []
const contains = (haystack: string, needle: string | null) => {
  const n = words(needle).join(' ')
  return n !== '' && ` ${words(haystack).join(' ')} `.includes(` ${n} `)
}

/** The free people who fit a vacancy, best first. Nobody is listed without a matching role or skill. */
export function matchVacancy(v: Vacancy, rows: PoolRow[]) {
  const title = words(v.designation)
  const text = [v.designation, v.job_category, v.description].join(' ')
  const out = []
  for (const r of rows) {
    if (r.mobile === null) continue
    const roles = [r.preferred_designation, r.previous_designation].map(words)
    const reasons: string[] = []
    let score = 0
    if (roles.some((w) => w.length > 0 && w.join(' ') === title.join(' '))) { score += 5; reasons.push('Same role') }
    else if (roles.some((w) => w.some((x) => !generic.has(x) && title.includes(x)))) { score += 3; reasons.push('Similar role') }
    const skills = r.skills.filter((s) => contains(text, s))
    if (skills.length > 0) { score += Math.min(skills.length, 3); reasons.push(`Has ${skills.join(', ')}`) }
    if (score === 0) continue
    const q = [r.qualification, r.specialization].find((x) => contains(v.qualification ?? '', x))
    if (q) { score += 2; reasons.push(q) }
    if (r.expected_salary !== null) {
      const over = v.salary_max !== null && r.expected_salary > v.salary_max
      score += over ? -2 : v.salary_max !== null ? 1 : 0
      reasons.push(`expects ₹${Number(r.expected_salary).toLocaleString('en-IN')}${over ? ', above the range' : ''}`)
    }
    if (r.pool_group === 'left') score += 0.5
    out.push({ ...r, reasons, score })
  }
  return out.sort((a, b) => b.score - a.score)
}

const outcomes: Record<string, string> = { rejected: 'Not selected', not_interested: 'Was not interested', offer_declined: 'Declined an offer', no_show: 'Did not turn up' }

export function poolLine(r: PoolRow): string {
  const at = r.client ? ` at ${r.client}` : ''
  if (r.pool_group === 'left') {
    const on = r.since ? ` on ${new Date(r.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : ''
    return `Left ${r.client ?? 'a job'}${on}`
  }
  if (r.pool_group === 'not_selected') return `${outcomes[r.stage ?? ''] ?? 'Not placed'}${at}`
  if (r.pool_group === 'in_process') return r.client ? `Being considered${at}` : 'Being considered for another vacancy'
  return 'Never put forward'
}

export function searchPool(rows: PoolRow[], q: string): PoolRow[] {
  const terms = words(q)
  return rows.filter((r) => {
    if (r.mobile === null) return false
    const hay = [r.full_name, r.code, r.mobile, r.qualification, r.specialization, r.district, r.preferred_designation, r.previous_designation, ...r.skills].join(' ').toLowerCase()
    return terms.every((t) => hay.includes(t))
  })
}
