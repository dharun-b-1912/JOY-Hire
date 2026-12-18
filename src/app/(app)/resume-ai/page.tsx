import { requireRole } from '@/lib/auth'
import { today } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { ResumeScreen } from './screen'

export default async function ResumeAiPage() {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const { data, error } = await (await createClient()).from('vacancies')
    .select('id, designation, job_category, description, qualification, salary_max, clients(name)').eq('status', 'open')
  if (error) throw new Error(error.message)
  const vacancies = data.map(({ clients, ...v }) => ({ ...v, client: (clients as unknown as { name: string } | null)?.name ?? '' }))
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Resume AI</h1>
        <p className="mt-2 text-sm text-muted-foreground">Read many resumes at once, see each person’s work history and best open vacancy, then save them or add them to the call queue.</p>
      </div>
      <ResumeScreen vacancies={vacancies} today={today()} />
    </div>
  )
}
