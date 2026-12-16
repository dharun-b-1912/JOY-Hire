import { parseResume } from './resume-parser'

/** What a CV's text says, keyed by the candidate form's field names. Only fields that were found. */
export function resumeFields(text: string): Record<string, string> {
  const r = parseResume(text)
  // CVs list jobs in either order: a current job (no end date) wins, then the latest start.
  const job = [...r.experience].sort((a, b) => Number(!b.end) - Number(!a.end) || b.start.localeCompare(a.start))[0]
  const months = r.experienceYears === undefined ? undefined : Math.round(r.experienceYears * 12)
  const found: Record<string, string | undefined> = {
    full_name: r.name,
    mobile: r.phone?.replace(/\D/g, '').slice(-10),
    email: r.email,
    state: r.state,
    pincode: r.pin,
    qualification: r.education,
    specialization: r.itiTrade,
    certifications: r.certifications.join(', '),
    skills: r.skills.join(', '),
    languages: r.languages.join(', '),
    experience_months: months ? String(months) : undefined,
    is_fresher: months === undefined ? (/\bfresher\b/i.test(text) ? 'true' : undefined) : String(months === 0),
    previous_employer: job?.employer,
    previous_designation: job?.title ?? (months ? r.trade : undefined),
  }
  return Object.fromEntries(Object.entries(found).filter((e): e is [string, string] => !!e[1]))
}
