import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { saveCandidate } from '../actions'
import { erasePerson, removeErasedFiles } from '../erase'
import { EraseForm } from '../erase-form'
import { CandidateFields } from '../fields'
import { History } from './history'
import { KycSection } from './kyc/section'

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const { id } = await params
  const db = await createClient()
  const { data: c } = await db.from('candidates').select('*').eq('id', id).maybeSingle()
  if (!c) notFound()
  if (c.erased_at) {
    const left = me.role === 'super_admin' ? (await db.from('erasure_files').select('path').eq('candidate_id', id)).data ?? [] : []
    return (
      <div className="max-w-2xl space-y-6">
        <div>
          <Link href="/candidates" className="text-sm text-primary underline">All candidates</Link>
          <h1 className="mt-1 text-2xl font-semibold">{c.full_name}</h1>
          <p className="text-sm text-muted-foreground">{c.code} · details deleted on request on {new Date(c.erased_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })}</p>
        </div>
        {left.length > 0 && (
          <ActionForm action={removeErasedFiles.bind(null, id)} submit="Remove identity files">
            <p role="alert" className="text-sm text-destructive">{left.length} identity file(s) still need to be removed.</p>
          </ActionForm>
        )}
        <History candidate={id} mobile={null} />
      </div>
    )
  }
  const sameEmail = c.email
    ? (await db.from('candidates').select('id, code, full_name').neq('id', id).ilike('email', c.email.replace(/[%_\\]/g, '\\$&')).limit(3)).data ?? []
    : []

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link href="/candidates" className="text-sm text-primary underline">All candidates</Link>
        <h1 className="mt-1 text-2xl font-semibold">{c.full_name}</h1>
        <p className="text-sm text-muted-foreground">{c.code} · {c.mobile}</p>
      </div>
      {sameEmail.map((o) => (
        <p key={o.id} className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          This email is also on <Link className="underline" href={`/candidates/${o.id}`}>{o.code}, {o.full_name}</Link>. Check it is not the same person.
        </p>
      ))}
      {me.role === 'management' ? (
        <dl className="space-y-2 text-sm">
          {[['Email', c.email], ['Qualification', c.qualification], ['District', c.district], ['Previous employer', c.previous_employer]].map(([k, v]) => (
            <div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v || '—'}</dd></div>
          ))}
        </dl>
      ) : (
        <details className={card}>
          <summary className="min-h-8 cursor-pointer font-medium">Bio-data</summary>
          <div className="mt-4">
            <ActionForm action={saveCandidate.bind(null, id)} submit="Save bio-data"><CandidateFields value={c} /></ActionForm>
          </div>
        </details>
      )}
      {c.previous_jobs.length > 0 && (
        <section className={`${card} space-y-2 text-sm`}>
          <h2 className="font-semibold">Work history from the resume</h2>
          <ul className="list-disc pl-5">
            {(c.previous_jobs as { employer: string; title: string; start: string; end: string }[]).map((j, i) => (
              <li key={i}>{j.title}, {j.employer} <span className="text-muted-foreground">({j.start.slice(0, 7)} to {j.end ? j.end.slice(0, 7) : 'now'})</span></li>
            ))}
          </ul>
        </section>
      )}
      <History candidate={id} mobile={c.mobile} />
      <KycSection candidate={id} consented={!!c.consent_at} role={me.role} />
      {me.role === 'super_admin' && (
        <EraseForm action={erasePerson.bind(null, id)} ask={`Type ${c.code} to confirm`}
          note="Removes their name, phone, address, identity documents, work history and call notes. Placement and money records stay, without their details. Printed invoices and client confirmation files are not changed." />
      )}
    </div>
  )
}
