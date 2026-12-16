import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { card, input, label } from '@/lib/form'
import { outcomes, stageLabels, steps } from '@/lib/stages'
import { createClient } from '@/lib/supabase/server'
import { today } from '@/lib/form'
import { submitJoining } from '@/app/(app)/placements/actions'
import { addApplication, moveApplication } from './actions'

type Row = {
  id: string
  stage: string
  candidates: { id: string; code: string; full_name: string } | null
  application_events: { id: number; to_stage: string; remarks: string | null; at: string }[]
}

export async function Board({ vacancy, open, canEdit }: { vacancy: string; open: boolean; canEdit: boolean }) {
  const db = await createClient()
  const { data, error } = await db.from('applications')
    .select('id, stage, candidates(id, code, full_name), application_events(id, to_stage, remarks, at)')
    .eq('vacancy_id', vacancy)
    .order('created_at')
    .order('id', { referencedTable: 'application_events' })
    .returns<Row[]>()
  if (error) throw new Error(error.message)
  const order = Object.keys(steps)

  return (
    <section className="space-y-4">
      <h2 className="font-semibold">Candidates for this vacancy <span className="font-normal text-muted-foreground">({data.length})</span></h2>
      {canEdit && open && (
        <ActionForm action={addApplication.bind(null, vacancy)} submit="Add candidate" className={`${card} max-w-xl space-y-3`}>
          <label className={label}>Candidate's mobile number or ID<input className={input} name="candidate" placeholder="98765 43210 or CAN-000001" required /></label>
        </ActionForm>
      )}
      {data.length === 0 && <p className="text-sm text-muted-foreground">No candidates in this vacancy yet.</p>}
      <div className="flex flex-col gap-4 md:flex-row md:overflow-x-auto md:pb-2">
        {Object.entries(stageLabels).map(([stage, title]) => {
          const rows = data.filter((a) => a.stage === stage)
          if (rows.length === 0) return null
          const next = order[order.indexOf(stage) + 1]
          const closed = stage in outcomes || stage === 'joined'
          return (
            <div key={stage} className="space-y-2 md:w-64 md:shrink-0">
              <h3 className="text-sm font-medium text-primary">{title} · {rows.length}</h3>
              {rows.map((a) => (
                <div key={a.id} className={`${card} space-y-1 !p-3`}>
                  <Link className="text-sm font-medium underline" href={`/candidates/${a.candidates?.id}`}>{a.candidates?.full_name}</Link>
                  <p className="text-xs text-muted-foreground">{a.candidates?.code}</p>
                  {a.application_events.length > 0 && (
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center text-xs text-primary">History</summary>
                      <ol className="space-y-1 text-xs text-muted-foreground">
                        {a.application_events.map((e) => (
                          <li key={e.id}>{new Date(e.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · {stageLabels[e.to_stage]}{e.remarks ? ` · ${e.remarks}` : ''}</li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {canEdit && stage === 'joining_pending' && (
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center text-xs text-primary">Record joining</summary>
                      <ActionForm action={submitJoining.bind(null, a.id)} submit="Send for approval" className="space-y-3 pt-1">
                        <label className={label}>Joining date<input className={input} name="joining_date" type="date" max={today()} required /></label>
                        <label className={label}>Annual CTC (₹)<input className={input} name="annual_ctc" type="number" min="1" step="0.01" required /></label>
                        <label className={label}>Employee code at the client (optional)<input className={input} name="employee_code" /></label>
                      </ActionForm>
                    </details>
                  )}
                  {canEdit && !closed && (
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center text-xs text-primary">Move</summary>
                      <ActionForm key={stage} action={moveApplication.bind(null, vacancy, a.id, stage)} submit="Move" className="space-y-3 pt-1">
                        <label className={label}>Move to
                          <select className={input} name="to">
                            {next && <option value={next}>{steps[next]}</option>}
                            {Object.entries(outcomes).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        </label>
                        <label className={label}>Note (needed for an outcome)<input className={input} name="remarks" /></label>
                      </ActionForm>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </section>
  )
}
