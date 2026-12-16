import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { saveCandidate } from '../actions'
import { CandidateFields } from '../fields'
import { ResumeFill } from './resume-fill'

export default async function NewCandidatePage() {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Register candidate</h1>
      <ActionForm action={saveCandidate.bind(null, null)} submit="Register candidate"><ResumeFill /><CandidateFields /></ActionForm>
    </div>
  )
}
