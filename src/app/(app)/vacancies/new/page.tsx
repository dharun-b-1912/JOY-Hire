import { requireRole } from '@/lib/auth'
import { saveVacancy } from '../actions'
import { vacancyOptions } from '../options'
import { VacancyForm } from '../vacancy-form'

export default async function NewVacancyPage() {
  await requireRole('super_admin', 'hr_manager')
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Add vacancy</h1>
      <VacancyForm action={saveVacancy.bind(null, null)} submit="Add vacancy" {...await vacancyOptions()} />
    </div>
  )
}
