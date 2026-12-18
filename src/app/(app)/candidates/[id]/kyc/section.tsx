import { ActionForm } from '@/components/action-form'
import { card, input, label } from '@/lib/form'
import type { AppRole } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import { recordConsent, uploadDocument, verifyDocument } from './actions'

const kinds: Record<string, string> = { aadhaar: 'Aadhaar', pan: 'PAN', address: 'Address proof', photo: 'Photo', resume: 'Resume', education: 'Education certificate', experience: 'Experience letter', relieving_letter: 'Relieving letter', salary_slip: 'Salary slip', offer_letter: 'Offer letter', bank: 'Bank proof', other: 'Other' }
const statuses: Record<string, string> = { pending: 'Pending', submitted: 'Submitted', under_verification: 'Under verification', verified: 'Verified', rejected: 'Rejected', resubmission_required: 'Resubmission required' }

export async function KycSection({ candidate, consented, role }: { candidate: string; consented: boolean; role: AppRole }) {
  const db = await createClient()
  const { data, error } = await db.from('kyc_documents').select('id, kind, id_last4, status, remarks').eq('candidate_id', candidate).order('created_at')
  if (error) throw new Error(error.message)
  const canAdd = role !== 'management'
  const canVerify = role === 'super_admin' || role === 'hr_manager'
  return (
    <section className="space-y-4">
      <h2 className="font-semibold">Documents</h2>
      {data.length === 0 && <p className="text-sm text-muted-foreground">No documents yet.</p>}
      {data.map((d) => (
        <div key={d.id} className={`${card} space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">{kinds[d.kind]}{d.id_last4 ? ` · ending ${d.id_last4}` : ''}</p>
            <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-900">{statuses[d.status]}</span>
          </div>
          {d.remarks && <p className="text-xs text-muted-foreground">{d.remarks}</p>}
          <a className="inline-flex min-h-11 items-center text-sm text-primary underline" href={`/candidates/kyc-file/${d.id}`} target="_blank" rel="noreferrer">Open</a>
          {canVerify && (
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-sm text-primary">Review</summary>
              <ActionForm action={verifyDocument.bind(null, candidate, d.id)} submit="Save review" className="space-y-3 pt-2">
                <label className={label}>Decision
                  <select className={input} name="status" defaultValue="verified">
                    <option value="verified">Verify</option>
                    <option value="under_verification">Under verification</option>
                    <option value="resubmission_required">Ask to resubmit</option>
                    <option value="rejected">Reject</option>
                  </select>
                </label>
                <label className={label}>Note (needed unless verifying)<input className={input} name="remarks" /></label>
              </ActionForm>
            </details>
          )}
        </div>
      ))}
      {canAdd && (consented ? (
        <ActionForm key="upload" action={uploadDocument.bind(null, candidate)} submit="Upload document" className={`${card} space-y-3`}>
          <label className={label}>Document type
            <select className={input} name="kind">{Object.entries(kinds).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className={label}>Last 4 characters of the ID number (optional)<input className={input} name="id_last4" maxLength={4} /></label>
          <label className={label}>File (PDF, JPG or PNG, up to 10 MB)<input className={`${input} py-2 text-sm`} name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required /></label>
        </ActionForm>
      ) : (
        <ActionForm key="consent" action={recordConsent.bind(null, candidate)} submit="Record consent" className={`${card} space-y-3`}>
          <p className="text-sm">Documents can be uploaded after the candidate has agreed to JOY keeping them.</p>
          <label className={label}>What the documents will be used for<input className={input} name="purpose" defaultValue="Identity verification and job placement" required /></label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="agreed" className="size-5 accent-emerald-700" required />The candidate has agreed</label>
        </ActionForm>
      ))}
    </section>
  )
}
