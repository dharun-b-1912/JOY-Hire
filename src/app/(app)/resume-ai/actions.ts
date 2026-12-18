'use server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { friendly } from '@/lib/form'
import { normalizeMobile } from '@/lib/phone'
import { createClient } from '@/lib/supabase/server'

type Person = { fields: Record<string, string>; jobs: { employer: string; title: string; start: string; end: string }[] }

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 500) : null)
const list = (v: unknown) => (s(v) ?? '').split(',').map((x) => x.trim()).filter(Boolean)
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')

export async function saveResumes(people: Person[]): Promise<{ added: number } | { error: string }> {
  const me = await requireRole('super_admin', 'hr_manager', 'recruiter')
  if (!Array.isArray(people) || people.length === 0) return { error: 'Tick the people to save first.' }
  if (people.length > 100) return { error: 'Save up to 100 people at a time.' }
  const rows = []
  for (const p of people) {
    const f = p?.fields ?? {}
    const full_name = s(f.full_name), mobile = normalizeMobile(String(f.mobile ?? ''))
    if (!full_name || !mobile) return { error: 'Everyone ticked needs a name and a 10-digit mobile number.' }
    const months = Number(f.experience_months)
    rows.push({
      full_name, mobile, email: s(f.email), state: s(f.state), pincode: s(f.pincode), qualification: s(f.qualification),
      specialization: s(f.specialization), certifications: s(f.certifications), skills: list(f.skills), languages: list(f.languages),
      is_fresher: f.is_fresher !== 'false', experience_months: Number.isInteger(months) && months > 0 && months < 1000 ? months : null,
      previous_employer: s(f.previous_employer), previous_designation: s(f.previous_designation),
      previous_jobs: (Array.isArray(p.jobs) ? p.jobs : []).slice(0, 10).map((j) => ({
        employer: (s(j?.employer) ?? '').slice(0, 120), title: (s(j?.title) ?? '').slice(0, 100), start: date(j?.start), end: date(j?.end),
      })),
      recruiter_id: me.role === 'recruiter' ? me.id : null,
    })
  }
  // A number already on file is left as it is: a CV never overwrites what was entered by hand.
  const { data, error } = await (await createClient()).from('candidates').upsert(rows, { onConflict: 'mobile', ignoreDuplicates: true }).select('id')
  if (error) return { error: friendly(error) }
  revalidatePath('/candidates')
  return { added: data.length }
}
