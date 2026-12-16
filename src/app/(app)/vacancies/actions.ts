'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'

const fields = (f: FormData) => ({
  client_id: text(f, 'client_id'),
  branch_id: text(f, 'branch_id'),
  department: text(f, 'department'),
  designation: text(f, 'designation'),
  job_category: text(f, 'job_category'),
  qualification: text(f, 'qualification'),
  experience: text(f, 'experience'),
  headcount: text(f, 'headcount'),
  salary_min: text(f, 'salary_min'),
  salary_max: text(f, 'salary_max'),
  annual_ctc: text(f, 'annual_ctc'),
  description: text(f, 'description'),
  joining_deadline: text(f, 'joining_deadline'),
  recruiter_id: text(f, 'recruiter_id'),
  priority: text(f, 'priority'),
  status: text(f, 'status'),
})

export async function saveVacancy(id: string | null, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const v = fields(f)
  if (!v.client_id || !v.department || !v.designation || !v.headcount) return { error: 'Choose a client and fill in the department, designation and number of positions.' }
  const db = await createClient()
  if (id) {
    const { error } = await db.from('vacancies').update(v).eq('id', id).select('id').single()
    if (error) return { error: friendly(error) }
    revalidatePath(`/vacancies/${id}`)
    return { message: 'Saved.' }
  }
  const { data, error } = await db.from('vacancies').insert(v).select('id').single()
  if (error) return { error: friendly(error) }
  redirect(`/vacancies/${data.id}`)
}
