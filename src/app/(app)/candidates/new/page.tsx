import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { saveCandidate } from '../actions'
import { CandidateFields } from '../fields'
import { ResumeFill } from './resume-fill'

export default async function NewCandidatePage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  // Only the id travels in the URL; the name and number are read here, under the caller's own access.
  const id = (await searchParams).lead
  const lead = id ? (await (await createClient()).from('call_leads').select('full_name, mobile').eq('id', id).maybeSingle()).data : null
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Register candidate</h1>
      <ActionForm action={saveCandidate.bind(null, null)} submit="Register candidate"><ResumeFill /><CandidateFields value={lead ?? undefined} /></ActionForm>
    </div>
  )
}
