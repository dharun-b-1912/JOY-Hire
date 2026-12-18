import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { outcomes } from '@/lib/stages'
import { createClient } from '@/lib/supabase/server'
import { saveResult, scheduleInterview } from './actions'

const modes: Record<string, string> = { in_person: 'In person', phone: 'Phone', video: 'Video' }
const results: Record<string, string> = { selected: 'Selected', rejected: 'Rejected', on_hold: 'On hold', no_show: 'No show' }

type Who = { candidates: { full_name: string } | null; vacancies: { designation: string; code: string } | null }
type Interview = { id: string; at: string; mode: string; interviewer: string | null; result: string | null; remarks: string | null; applications: Who | null }
type Application = Who & { id: string; stage: string }

export default async function InterviewsPage() {
  const me = await requireRole('super_admin', 'management', 'hr_manager', 'recruiter')
  const canEdit = me.role !== 'management'
  const db = await createClient()
  const [interviews, applications] = await Promise.all([
    db.from('interviews').select('id, at, mode, interviewer, result, remarks, applications(candidates(full_name), vacancies(designation, code))').order('at').returns<Interview[]>(),
    db.from('applications').select('id, stage, candidates(full_name), vacancies(designation, code)').order('created_at', { ascending: false }).returns<Application[]>(),
  ])
  if (interviews.error) throw new Error(interviews.error.message)
  if (applications.error) throw new Error(applications.error.message)
  const now = Date.now()
  const upcoming = interviews.data.filter((i) => !i.result && Date.parse(i.at) >= now)
  const past = interviews.data.filter((i) => i.result || Date.parse(i.at) < now).reverse()
  const active = applications.data.filter((a) => a.stage !== 'joined' && !(a.stage in outcomes))

  const list = (title: string, rows: Interview[], empty: string) => (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      {rows.map((i) => (
        <div key={i.id} className={`${card} space-y-1`}>
          <p className="text-sm font-medium">{i.applications?.candidates?.full_name} <span className="font-normal text-muted-foreground">· {i.applications?.vacancies?.designation} · {i.applications?.vacancies?.code}</span></p>
          <p className="text-xs text-muted-foreground">{new Date(i.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} · {modes[i.mode]}{i.interviewer ? ` · ${i.interviewer}` : ''}{i.result ? ` · ${results[i.result]}` : ''}</p>
          {i.remarks && <p className="text-xs text-muted-foreground">{i.remarks}</p>}
          {canEdit && (
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-xs text-primary">{i.result ? 'Change result' : 'Record result'}</summary>
              <ActionForm action={saveResult.bind(null, i.id)} submit="Save result" className="space-y-3 pt-1">
                <label className={label}>Result
                  <select className={input} name="result" defaultValue={i.result ?? ''}>
                    <option value="">Choose</option>
                    {Object.entries(results).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className={label}>Note<input className={input} name="remarks" defaultValue={i.remarks ?? ''} /></label>
              </ActionForm>
            </details>
          )}
        </div>
      ))}
    </section>
  )

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Interviews</h1>
      {canEdit && (active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Add a candidate to a vacancy first, then you can schedule their interview here.</p>
      ) : (
        <details className={card}>
          <summary className="min-h-8 cursor-pointer font-medium">Schedule an interview</summary>
          <ActionForm action={scheduleInterview} submit="Schedule" className="mt-4 space-y-3">
            <label className={label}>Candidate and vacancy
              <select className={input} name="application_id">
                {active.map((a) => <option key={a.id} value={a.id}>{a.candidates?.full_name} · {a.vacancies?.designation} ({a.vacancies?.code})</option>)}
              </select>
            </label>
            <label className={label}>Date and time<input className={input} name="at" type="datetime-local" required /></label>
            <label className={label}>Mode
              <select className={input} name="mode">{Object.entries(modes).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
            <label className={label}>Interviewer (optional)<input className={input} name="interviewer" /></label>
          </ActionForm>
        </details>
      ))}
      {list('Upcoming', upcoming, 'No upcoming interviews.')}
      {list('Past', past, 'No past interviews.')}
    </div>
  )
}
