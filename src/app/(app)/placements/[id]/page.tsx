import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { inr } from '@/lib/money'
import { createClient } from '@/lib/supabase/server'
import { decideJoining } from '../actions'
import { statusLabels } from '../labels'

type Placement = {
  id: string; code: string; employee_name: string; employee_code: string | null; status: string
  joining_date: string; end_date: string | null; retention_days: number | null; last_working_date: string | null
  decision_remarks: string | null
  clients: { name: string } | null
  vacancies: { code: string; designation: string; department: string } | null
}
type Fees = { annual_ctc: number; fee_percent: number | null; fee: number | null; agreement_version: number | null }

export default async function PlacementPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { id } = await params
  const db = await createClient()
  const [placement, fees] = await Promise.all([
    db.from('placements').select('*, clients(name), vacancies(code, designation, department)').eq('id', id).maybeSingle<Placement>(),
    db.from('placement_fees').select('annual_ctc, fee_percent, fee, agreement_version').eq('placement_id', id).maybeSingle<Fees>(),
  ])
  const p = placement.data
  if (!p) notFound()
  if (fees.error) throw new Error(fees.error.message)
  const f = fees.data
  const approver = me.role === 'super_admin' || me.role === 'hr_manager'
  const rows: [string, string | null][] = [
    ['Status', statusLabels[p.status]],
    ['Client', p.clients?.name ?? null],
    ['Vacancy', p.vacancies ? `${p.vacancies.designation}, ${p.vacancies.department} (${p.vacancies.code})` : null],
    ['Employee code', p.employee_code],
    ['Joining date (Day 1)', p.joining_date],
    ['Retention period', p.retention_days ? `${p.retention_days} days, ending ${p.end_date}` : null],
    ['Last working day', p.last_working_date],
    ['Annual CTC', f ? inr(f.annual_ctc) : null],
    ['Consulting fee', f?.fee != null ? `${inr(f.fee)} at ${f.fee_percent}% (terms v${f.agreement_version})` : null],
    [p.status === 'rejected' ? 'Why it was rejected' : 'Approval note', p.decision_remarks],
  ]
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link className="text-sm text-primary underline" href="/placements">All placements</Link>
        <h1 className="mt-2 text-2xl font-semibold">{p.employee_name}</h1>
        <p className="text-sm text-muted-foreground">{p.code}</p>
      </div>
      <dl className={`${card} space-y-2 text-sm`}>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>
        ))}
      </dl>
      {p.status === 'pending_approval' && (approver ? (
        <section className="space-y-4">
          <ActionForm action={decideJoining.bind(null, p.id, true)} submit="Approve joining" className={`${card} space-y-3`}>
            <p className="text-sm">Approving locks in the client’s fee % and retention period as they stand on the joining date, and records the fee as under guarantee.</p>
            <label className={label}>Note (optional)<input className={input} name="remarks" /></label>
          </ActionForm>
          <ActionForm action={decideJoining.bind(null, p.id, false)} submit="Reject" variant="outline" className={`${card} space-y-3`}>
            <label className={label}>Why is it being rejected?<input className={input} name="remarks" required /></label>
          </ActionForm>
        </section>
      ) : <p className="text-sm text-muted-foreground">An HR Manager needs to approve this joining.</p>)}
    </div>
  )
}
