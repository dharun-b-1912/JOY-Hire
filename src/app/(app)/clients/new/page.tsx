import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { createClientCompany } from '../actions'
import { ClientFields } from '../fields'

export default async function NewClientPage() {
  await requireRole('super_admin', 'hr_manager')
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">Add client</h1>
      <ActionForm action={createClientCompany} submit="Add client"><ClientFields /></ActionForm>
    </div>
  )
}
