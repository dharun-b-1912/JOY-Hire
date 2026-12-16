import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label, today } from '@/lib/form'
import { inr } from '@/lib/money'
import { chainDays } from '@/lib/replacement'
import { createClient } from '@/lib/supabase/server'
import { statusLabels } from '../../placements/labels'
import { approveRecovery, assignReplacement, closeReplacement, submitReplacementJoining } from '../actions'
import { caseLabels, policyLabels } from '../labels'

type Case = {
  id: string; code: string; status: string; policy: string; retention_days: number; deadline: string
  closed_reason: string | null; recruiter_id: string | null; vacancy_id: string; original_placement_id: string
  clients: { name: string } | null
  vacancies: { code: string; designation: string } | null
}
type Person = { id: string; code: string; employee_name: string; status: string; attempt: number; joining_date: string; end_date: string | null; last_working_date: string | null }
type Candidate = { id: string; candidates: { code: string; full_name: string } | null }

export default async function ReplacementPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  const { id } = await params
  const db = await createClient()
  const { data: c } = await db.from('replacement_cases').select('*, clients(name), vacancies(code, designation)').eq('id', id).maybeSingle<Case>()
  if (!c) notFound()
  const approver = me.role === 'super_admin' || me.role === 'hr_manager'
  const [people, candidates, recruiters, ledger] = await Promise.all([
    db.from('placements').select('id, code, employee_name, status, attempt, joining_date, end_date, last_working_date')
      .or(`id.eq.${c.original_placement_id},replacement_case_id.eq.${c.id}`).order('attempt').order('created_at').returns<Person[]>(),
    db.from('applications').select('id, candidates(code, full_name)').eq('vacancy_id', c.vacancy_id).eq('stage', 'joining_pending').returns<Candidate[]>(),
    approver ? db.from('profiles').select('id, full_name').eq('role', 'recruiter').eq('is_active', true).order('full_name') : null,
    db.from('ledger_entries').select('kind, amount').eq('placement_id', c.original_placement_id).in('kind', ['reversal', 'recovery']),
  ])
  if (people.error) throw new Error(people.error.message)
  if (ledger.error) throw new Error(ledger.error.message)
  const chain = people.data.filter((p) => ['live', 'completed', 'left_early'].includes(p.status))
  const days = chainDays(chain, c.retention_days, today())
  const reversal = ledger.data.find((l) => l.kind === 'reversal')
  const recovered = ledger.data.find((l) => l.kind === 'recovery')
  const rows: [string, string | null][] = [
    ['Status', caseLabels[c.status]],
    ['Client', c.clients?.name ?? null],
    ['Vacancy', c.vacancies ? `${c.vacancies.designation} (${c.vacancies.code})` : null],
    ['Terms', policyLabels[c.policy]],
    ['Find a replacement by', c.deadline],
    ['Days served so far', `${days.served} of ${c.retention_days}`],
    ['Days the seat was empty', c.status === 'not_filled' ? null : String(days.vacant)],
    ['Why it was closed', c.closed_reason],
    ['Fee reversed', reversal ? inr(-reversal.amount) : null],
    ['Fee recovered', recovered ? inr(recovered.amount) : null],
  ]
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link className="text-sm text-primary underline" href="/replacements">All replacements</Link>
        <h1 className="mt-2 text-2xl font-semibold">Replacement {c.code}</h1>
      </div>
      <dl className={`${card} space-y-2 text-sm`}>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>
        ))}
      </dl>
      <section className="space-y-2">
        <h2 className="font-semibold">Who has held this seat</h2>
        {people.data.map((p) => (
          <Link key={p.id} className={`${card} block space-y-1 hover:bg-muted/50`} href={`/placements/${p.id}`}>
            <p className="text-sm font-medium">{p.employee_name} <span className="font-normal text-muted-foreground">· {p.attempt === 0 ? 'original' : `replacement ${p.attempt}`}</span></p>
            <p className="text-xs text-muted-foreground">{p.code} · joined {p.joining_date}{p.last_working_date ? ` · last day ${p.last_working_date}` : ''} · {statusLabels[p.status]}</p>
          </Link>
        ))}
      </section>
      {c.status === 'open' && me.role !== 'management' && me.role !== 'accounts' && (
        <details className={card} open>
          <summary className="min-h-8 cursor-pointer font-medium">Record replacement joining</summary>
          {candidates.data?.length ? (
            <ActionForm action={submitReplacementJoining.bind(null, c.id)} submit="Send for approval" className="mt-4 space-y-3">
              <label className={label}>Who joined?
                <select className={input} name="application_id">
                  {candidates.data.map((a) => <option key={a.id} value={a.id}>{a.candidates?.full_name} ({a.candidates?.code})</option>)}
                </select>
              </label>
              <label className={label}>Joining date<input className={input} name="joining_date" type="date" max={today()} required /></label>
              <label className={label}>Employee code at the client (optional)<input className={input} name="employee_code" /></label>
            </ActionForm>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Nobody is at Joining pending yet. If the vacancy is closed, ask an HR Manager to reopen it first. Then add the candidate to <Link className="text-primary underline" href={`/vacancies/${c.vacancy_id}`}>the vacancy</Link> and move them to Joining pending first. Then record the joining here, not with “Record joining”, so no second fee is charged.
            </p>
          )}
        </details>
      )}
      {approver && (c.status === 'open' || c.status === 'joined') && (
        <ActionForm key={c.recruiter_id ?? 'none'} action={assignReplacement.bind(null, c.id)} submit="Assign" variant="outline" className={`${card} space-y-3`}>
          <label className={label}>Recruiter working on this
            <select className={input} name="recruiter_id" defaultValue={c.recruiter_id ?? ''} required>
              <option value="">Nobody yet</option>
              {recruiters?.data?.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
            </select>
          </label>
        </ActionForm>
      )}
      {approver && c.status === 'completed' && reversal && !recovered && (
        <ActionForm action={approveRecovery.bind(null, c.id)} submit="Approve fee recovery" className={`${card} space-y-3`}>
          <p className="text-sm">The replacement completed and the client confirmed it. Approving adds {inr(-reversal.amount)} back to revenue.</p>
          <label className={label}>Note (optional)<input className={input} name="remarks" /></label>
        </ActionForm>
      )}
      {approver && c.status === 'open' && (
        <details className={card}>
          <summary className="min-h-8 cursor-pointer font-medium">Close as not filled</summary>
          <ActionForm action={closeReplacement.bind(null, c.id)} submit="Close case" variant="outline" className="mt-4 space-y-3">
            <p className="text-sm">The fee stays reversed and no replacement can be recorded on this case afterwards.</p>
            <label className={label}>Why?<input className={input} name="reason" required /></label>
          </ActionForm>
        </details>
      )}
    </div>
  )
}
