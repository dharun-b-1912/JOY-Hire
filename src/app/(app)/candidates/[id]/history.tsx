import Link from 'next/link'
import { card } from '@/lib/form'
import { stageLabels } from '@/lib/stages'
import { createClient } from '@/lib/supabase/server'
import { outcomes } from '../../calls/labels'
import { statusLabels } from '../../placements/labels'

type Line = { at: string; title: string; detail?: string | null; href?: string }

const day = (at: string) => new Date(at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })

/** Every application, interview, call and placement of one person, newest first. Row-level security decides what is visible. */
export async function History({ candidate, mobile }: { candidate: string; mobile: string | null }) {
  const db = await createClient()
  const [applications, placements, calls] = await Promise.all([
    db.from('applications').select('id, stage, created_at, vacancy_id, vacancies(designation, clients(name)), interviews(at, result)').eq('candidate_id', candidate),
    db.from('placements').select('id, status, joining_date, last_working_date, clients(name)').eq('candidate_id', candidate),
    mobile
      ? db.from('calls').select('id, outcome, remarks, submitted_at, lead_id, call_leads!inner(mobile)').eq('call_leads.mobile', mobile).not('submitted_at', 'is', null)
      : { data: [], error: null },
  ])
  for (const r of [applications, placements, calls]) if (r.error) throw new Error(r.error.message)
  type Application = { stage: string; created_at: string; vacancy_id: string; vacancies: { designation: string; clients: { name: string } | null } | null; interviews: { at: string; result: string | null }[] }
  const lines: Line[] = []
  for (const a of applications.data as unknown as Application[]) {
    const job = a.vacancies ? `${a.vacancies.designation} · ${a.vacancies.clients?.name ?? ''}` : 'a vacancy'
    lines.push({ at: a.created_at, title: `Put forward for ${job}`, detail: `Now: ${stageLabels[a.stage] ?? a.stage}`, href: `/vacancies/${a.vacancy_id}` })
    for (const i of a.interviews) lines.push({ at: i.at, title: `Interview for ${job}`, detail: i.result ? `Result: ${i.result.replace('_', ' ')}` : 'No result yet' })
  }
  for (const p of placements.data as unknown as { id: string; status: string; joining_date: string; last_working_date: string | null; clients: { name: string } | null }[]) {
    lines.push({ at: p.joining_date, title: `Joined ${p.clients?.name ?? 'a client'}`, detail: `${statusLabels[p.status] ?? p.status}${p.last_working_date ? ` · last day ${day(p.last_working_date)}` : ''}`, href: `/placements/${p.id}` })
  }
  for (const c of calls.data!) lines.push({ at: c.submitted_at!, title: `Call: ${outcomes[c.outcome ?? ''] ?? 'logged'}`, detail: c.remarks, href: `/calls/${c.lead_id}` })
  lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return (
    <section className={`${card} space-y-2 text-sm`}>
      <h2 className="font-semibold">History</h2>
      {lines.length === 0 && <p className="text-muted-foreground">No applications, calls or placements yet.</p>}
      <ol className="space-y-3">
        {lines.map((l, i) => (
          <li key={i} className="border-l-2 pl-3">
            <p className="text-xs text-muted-foreground">{day(l.at)}</p>
            {l.href ? <Link className="text-primary underline" href={l.href}>{l.title}</Link> : <p>{l.title}</p>}
            {l.detail && <p className="text-muted-foreground">{l.detail}</p>}
          </li>
        ))}
      </ol>
    </section>
  )
}
