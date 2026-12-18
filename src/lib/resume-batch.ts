import { career } from './career'
import { resumeFields } from './resume-fields'
import { parseResume } from './resume-parser'
import { matchVacancy, type PoolRow } from './talent'

export type OpenVacancy = { id: string; designation: string; job_category: string | null; description: string | null; qualification: string | null; salary_max: number | null; client: string }

/** Everything the bulk screen shows about one CV. */
export function screenResume(text: string, vacancies: OpenVacancy[], today: string) {
  const fields = resumeFields(text)
  const jobs = parseResume(text).experience.map(({ employer, title, start, end }) => ({ employer, title, start, end }))
  const figures = career(jobs, today)
  const stated = Number(fields.experience_months ?? 0)
  // Dated jobs give the figure shown on screen, so save that same figure.
  if (figures.months > 0) Object.assign(fields, { experience_months: String(figures.months), is_fresher: 'false' })
  const person: PoolRow = {
    id: '', code: '', full_name: fields.full_name ?? '', mobile: fields.mobile ?? '', qualification: fields.qualification ?? null,
    specialization: fields.specialization ?? null, skills: fields.skills?.split(', ') ?? [], district: null, preferred_designation: null,
    previous_designation: fields.previous_designation ?? null, expected_salary: null, pool_group: 'never', stage: null, since: null, client: null, hold_reason: null,
  }
  const [match] = vacancies
    .flatMap((v) => matchVacancy(v, [person]).map((m) => ({ id: v.id, label: `${v.designation} · ${v.client}`, designation: v.designation, reasons: m.reasons, score: m.score })))
    .sort((a, b) => b.score - a.score)
  return {
    fields, jobs,
    // Without dated jobs the CV's own figure is all we have, and it says nothing about stability.
    career: jobs.length === 0 && stated > 0 ? { ...figures, months: stated, stability: 'Not known' } : figures,
    match: match ?? null,
  }
}
