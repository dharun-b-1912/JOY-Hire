'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { normalizeMobile } from '@/lib/phone'
import { createClient } from '@/lib/supabase/server'

const list = (f: FormData, key: string) =>
  (text(f, key) ?? '').split(',').map((s) => s.trim()).filter(Boolean)

export async function saveCandidate(id: string | null, _: Result, f: FormData): Promise<Result> {
  const me = await requireRole('super_admin', 'hr_manager', 'recruiter')
  const mobile = normalizeMobile(text(f, 'mobile') ?? '')
  if (!text(f, 'full_name')) return { error: 'Enter the full name.' }
  if (!mobile) return { error: 'Enter a valid 10-digit mobile number.' }

  const t = (k: string) => text(f, k)
  const values = {
    full_name: t('full_name'), mobile, alt_mobile: t('alt_mobile'), email: t('email'), dob: t('dob'), gender: t('gender'),
    current_address: t('current_address'), permanent_address: t('permanent_address'), district: t('district'), state: t('state'),
    pincode: t('pincode'), preferred_location: t('preferred_location'), emergency_contact: t('emergency_contact'),
    qualification: t('qualification'), specialization: t('specialization'), institution: t('institution'),
    passing_year: t('passing_year'), certifications: t('certifications'), skills: list(f, 'skills'), languages: list(f, 'languages'),
    is_fresher: f.get('is_fresher') === 'true', experience_months: t('experience_months'),
    previous_employer: t('previous_employer'), previous_designation: t('previous_designation'),
    current_salary: t('current_salary'), expected_salary: t('expected_salary'), notice_days: t('notice_days'),
    preferred_designation: t('preferred_designation'), source: t('source'),
  }

  const db = await createClient()
  const result = id
    ? await db.from('candidates').update(values).eq('id', id).select('id').single()
    : await db.from('candidates').insert({ ...values, recruiter_id: me.role === 'recruiter' ? me.id : null }).select('id').single()

  if (result.error) {
    if (result.error.code === '23505') {
      const { data } = await db.from('candidates').select('id, code, full_name').eq('mobile', mobile).maybeSingle()
      if (data) return { error: `This number belongs to ${data.code}, ${data.full_name}.`, link: { href: `/candidates/${data.id}`, label: 'Open that candidate' } }
    }
    return { error: friendly(result.error) }
  }
  if (id) {
    revalidatePath(`/candidates/${id}`)
    return { message: 'Saved.' }
  }
  redirect(`/candidates/${result.data.id}`)
}
