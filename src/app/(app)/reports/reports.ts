import type { AppRole } from '@/lib/roles'
import { all } from '@/lib/all'
import { clientRetention, documentCounts, monthlySummary, profitByMonth, stageCounts } from '@/lib/dashboards'
import { today } from '@/lib/form'
import type { createClient } from '@/lib/supabase/server'
import { stageLabels } from '@/lib/stages'
import { issues } from '../follow-ups/labels'
import { statusLabels } from '../placements/labels'

type Db = Awaited<ReturnType<typeof createClient>>
export type Filters = { from: string | null; to: string | null; client: string | null; status: string | null }
type Table = { header: string[]; rows: unknown[][] }

const people: AppRole[] = ['super_admin', 'management', 'hr_manager']
const money: AppRole[] = ['super_admin', 'management', 'accounts']
const kyc: AppRole[] = ['super_admin', 'hr_manager']

const within = (day: string, f: Filters) => (!f.from || day >= f.from) && (!f.to || day <= f.to)
const india = (at: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(at))

type Who = { code: string; employee_name: string; client_id: string; clients: { name: string } | null }
type Placement = Who & { id: string; status: string; joining_date: string; end_date: string; last_working_date: string | null; attempt: number }

async function placements(db: Db, f: Filters) {
  return all<Placement>((a, b) => {
    let q = db.from('placements').select('id, code, employee_name, client_id, status, joining_date, end_date, last_working_date, attempt, clients(name)')
    if (f.client) q = q.eq('client_id', f.client)
    return q.order('joining_date').order('id').range(a, b)
  })
}

export const reports: Record<string, { label: string; about: string; roles: AppRole[]; run: (db: Db, f: Filters) => Promise<Table> }> = {
  placements: {
    label: 'Placements', about: 'Everyone placed, by joining date. Uses the status filter.', roles: people,
    run: async (db, f) => ({
      header: ['Code', 'Employee', 'Client', 'Status', 'Joined', 'Guarantee ends', 'Last working day'],
      rows: (await placements(db, f)).filter((p) => within(p.joining_date, f) && (!f.status || p.status === f.status))
        .map((p) => [p.code, p.employee_name, p.clients?.name, statusLabels[p.status] ?? p.status, p.joining_date, p.end_date, p.last_working_date]),
    }),
  },
  'guarantee-expiry': {
    label: 'Guarantee expiry', about: 'People under guarantee, by the date it ends.', roles: people,
    run: async (db, f) => ({
      header: ['Code', 'Employee', 'Client', 'Joined', 'Guarantee ends', 'Period over?'],
      rows: (await placements(db, f)).filter((p) => p.status === 'live' && within(p.end_date, f))
        .sort((x, y) => x.end_date.localeCompare(y.end_date))
        .map((p) => [p.code, p.employee_name, p.clients?.name, p.joining_date, p.end_date, p.end_date < today() ? 'Yes' : 'No']),
    }),
  },
  'follow-ups': {
    label: 'Follow-ups', about: 'Every follow-up logged, by date.', roles: people,
    run: async (db, f) => {
      const rows = await all<{ at: string; day: number; channel: string; outcome: string; risk: string; remarks: string | null; issues: string[]; next_date: string | null; placements: Who }>((a, b) => {
        let q = db.from('follow_ups').select('at, day, channel, outcome, risk, remarks, issues, next_date, placements!inner(code, employee_name, client_id, clients(name))')
        if (f.client) q = q.eq('placements.client_id', f.client)
        return q.order('at').order('id').range(a, b)
      })
      return {
        header: ['Date', 'Code', 'Employee', 'Client', 'Day', 'Channel', 'Outcome', 'Risk', 'Problems', 'Call again on', 'Remarks'],
        rows: rows.filter((r) => within(india(r.at), f))
          .map((r) => [india(r.at), r.placements.code, r.placements.employee_name, r.placements.clients?.name, r.day, r.channel, r.outcome, r.risk, r.issues.map((i) => issues[i] ?? i).join(', '), r.next_date, r.remarks]),
      }
    },
  },
  replacements: {
    label: 'Replacements', about: 'Free replacement cases, by the date they opened.', roles: people,
    run: async (db, f) => {
      const rows = await all<{ code: string; status: string; deadline: string | null; created_at: string; closed_reason: string | null; clients: { name: string } | null; placements: { code: string; employee_name: string } | null }>((a, b) => {
        let q = db.from('replacement_cases').select('code, status, deadline, created_at, closed_reason, clients(name), placements!original_placement_id(code, employee_name)')
        if (f.client) q = q.eq('client_id', f.client)
        return q.order('created_at').order('id').range(a, b)
      })
      return {
        header: ['Case', 'Opened', 'Client', 'Who left', 'Placement', 'Deadline', 'Status', 'Days open', 'Closing note'],
        rows: rows.filter((r) => within(india(r.created_at), f))
          .map((r) => [r.code, india(r.created_at), r.clients?.name, r.placements?.employee_name, r.placements?.code, r.deadline, r.status,
            r.status === 'open' ? (Date.parse(today()) - Date.parse(india(r.created_at))) / 86_400_000 : null, r.closed_reason]),
      }
    },
  },
  'recruiter-performance': {
    label: 'Recruiter performance', about: 'Joinings, retention and fees per recruiter. The client filter does not apply.', roles: people,
    run: async (db, f) => {
      const { data, error } = await db.rpc('recruiter_performance', { p_from: f.from, p_to: f.to })
      if (error) throw new Error(error.message)
      return {
        header: ['Recruiter', 'Joinings', 'Under guarantee', 'Completed', 'Left early', 'Retention %', 'Secured', 'Reversed', 'Net fees'],
        rows: (data as Record<string, unknown>[]).map((r) => [r.name, r.joinings, r.live, r.completed, r.left_early, r.retention_percent, r.secured, r.reversed, r.net]),
      }
    },
  },
  'client-retention': {
    label: 'Client retention', about: 'How many placed people stayed, per client, by joining date. Free replacements are not counted.', roles: people,
    run: async (db, f) => ({
      header: ['Client', 'Joinings', 'Under guarantee', 'Completed', 'Left early', 'Retention %'],
      rows: clientRetention((await placements(db, f)).filter((p) => within(p.joining_date, f)))
        .map((r) => [r.name, r.joinings, r.live, r.completed, r.left_early, r.percent]),
    }),
  },
  'employee-master': {
    label: 'Employee master', about: 'Everyone who joined a client, with contact details, by joining date.', roles: people,
    run: async (db, f) => {
      const rows = await all<Who & { status: string; joining_date: string; candidates: { code: string; mobile: string; district: string | null; qualification: string | null } | null; vacancies: { department: string; designation: string } | null }>((a, b) => {
        let q = db.from('placements').select('code, employee_name, client_id, status, joining_date, clients(name), candidates(code, mobile, district, qualification), vacancies(department, designation)')
          .in('status', ['live', 'completed', 'left_early'])
        if (f.client) q = q.eq('client_id', f.client)
        return q.order('joining_date').order('id').range(a, b)
      })
      return {
        header: ['Placement', 'Candidate', 'Name', 'Mobile', 'District', 'Qualification', 'Client', 'Department', 'Designation', 'Joined', 'Status'],
        rows: rows.filter((r) => within(r.joining_date, f))
          .map((r) => [r.code, r.candidates?.code, r.employee_name, r.candidates?.mobile, r.candidates?.district, r.candidates?.qualification, r.clients?.name, r.vacancies?.department, r.vacancies?.designation, r.joining_date, statusLabels[r.status] ?? r.status]),
      }
    },
  },
  'candidate-kyc': {
    label: 'Candidate KYC', about: 'Consent and document checks per candidate, by the date registered. No ID numbers. The client filter does not apply.', roles: kyc,
    run: async (db, f) => {
      const [candidates, documents] = await Promise.all([
        all<{ id: string; code: string; full_name: string; consent_at: string | null; created_at: string }>((a, b) =>
          db.from('candidates').select('id, code, full_name, consent_at, created_at').is('erased_at', null).order('created_at').order('id').range(a, b)),
        all<{ candidate_id: string; status: string }>((a, b) => db.from('kyc_documents').select('candidate_id, status').order('id').range(a, b)),
      ])
      const count = documentCounts(documents)
      return {
        header: ['Candidate', 'Name', 'Registered', 'Consent given', 'Verified', 'Waiting', 'Rejected or to resend'],
        rows: candidates.filter((c) => within(india(c.created_at), f)).map((c) => {
          const n = count(c.id)
          return [c.code, c.full_name, india(c.created_at), c.consent_at ? india(c.consent_at) : 'No', n.verified, n.waiting, n.rejected]
        }),
      }
    },
  },
  'vacancy-funnel': {
    label: 'Vacancy funnel', about: 'Where each candidate is now, per vacancy, by the date the vacancy was added.', roles: people,
    run: async (db, f) => {
      const [vacancies, applications] = await Promise.all([
        all<{ id: string; code: string; department: string; designation: string; status: string; headcount: number; created_at: string; clients: { name: string } | null }>((a, b) => {
          let q = db.from('vacancies').select('id, code, department, designation, status, headcount, created_at, clients(name)')
          if (f.client) q = q.eq('client_id', f.client)
          return q.order('created_at').order('id').range(a, b)
        }),
        all<{ vacancy_id: string; stage: string }>((a, b) => db.from('applications').select('vacancy_id, stage').order('id').range(a, b)),
      ])
      const counts = stageCounts(applications, Object.keys(stageLabels))
      return {
        header: ['Vacancy', 'Client', 'Department', 'Designation', 'Status', 'Openings', ...Object.values(stageLabels)],
        rows: vacancies.filter((v) => within(india(v.created_at), f))
          .map((v) => [v.code, v.clients?.name, v.department, v.designation, v.status, v.headcount, ...counts(v.id)]),
      }
    },
  },
  'monthly-placements': {
    label: 'Monthly placement summary', about: 'Joinings per month and how they stand now. Free replacements are not counted.', roles: people,
    run: async (db, f) => ({
      header: ['Month', 'Joinings', 'Under guarantee', 'Completed', 'Left early'],
      rows: monthlySummary((await placements(db, f)).filter((p) => within(p.joining_date, f)))
        .map((r) => [r.month, r.joinings, r.live, r.completed, r.left_early]),
    }),
  },
  'revenue-ledger': {
    label: 'Revenue ledger', about: 'Fees secured, reversed and recovered, by the date recorded.', roles: money,
    run: async (db, f) => {
      const rows = await all<{ at: string; kind: string; amount: number; reason: string | null; placements: Who }>((a, b) => {
        let q = db.from('ledger_entries').select('at, kind, amount, reason, placements!inner(code, employee_name, client_id, clients(name))')
        if (f.client) q = q.eq('placements.client_id', f.client)
        return q.order('at').order('id').range(a, b)
      })
      return {
        header: ['Date', 'Code', 'Employee', 'Client', 'Entry', 'Amount', 'Reason'],
        rows: rows.filter((r) => within(india(r.at), f))
          .map((r) => [india(r.at), r.placements.code, r.placements.employee_name, r.placements.clients?.name, r.kind, Number(r.amount), r.reason]),
      }
    },
  },
  profitability: {
    label: 'Profitability', about: 'Fees less costs, month by month. The client and status filters do not apply.', roles: money,
    run: async (db, f) => {
      const [ledger, costs] = await Promise.all([
        all<{ kind: string; amount: number; at: string }>((a, b) => db.from('ledger_entries').select('kind, amount, at').order('at').order('id').range(a, b)),
        all<{ spent_on: string; amount: number }>((a, b) => db.from('costs').select('spent_on, amount').order('spent_on').order('id').range(a, b)),
      ])
      return {
        header: ['Month', 'Fees', 'Costs', 'Profit'],
        rows: profitByMonth(ledger.filter((l) => within(india(l.at), f)), costs.filter((c) => within(c.spent_on, f)))
          .map((m) => [m.month, m.fees, m.costs, m.profit]),
      }
    },
  },
  invoices: {
    label: 'Invoices and outstanding', about: 'Every invoice with what was paid and what is still owed, by invoice date.', roles: money,
    run: async (db, f) => {
      const [rows, clients] = await Promise.all([
        all<{ number: string; client_id: string; issue_date: string; due_date: string; total: number; paid: number; tds: number; credited: number; outstanding: number; status: string }>((a, b) => {
          let q = db.from('invoice_balances').select('*')
          if (f.client) q = q.eq('client_id', f.client)
          return q.order('issue_date').order('id').range(a, b)
        }),
        all<{ id: string; name: string }>((a, b) => db.from('clients').select('id, name').order('id').range(a, b)),
      ])
      const names = new Map(clients.map((c) => [c.id, c.name]))
      return {
        header: ['Invoice', 'Client', 'Date', 'Due', 'Total', 'Paid', 'TDS', 'Credited', 'Outstanding', 'Status'],
        rows: rows.filter((r) => within(r.issue_date, f))
          .map((r) => [r.number, names.get(r.client_id), r.issue_date, r.due_date, Number(r.total), Number(r.paid), Number(r.tds), Number(r.credited), Number(r.outstanding), r.status]),
      }
    },
  },
}

const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

export function filtersFrom(q: URLSearchParams): Filters {
  const client = q.get('client'), status = q.get('status')
  return {
    from: date(q.get('from')), to: date(q.get('to')),
    client: client && /^[0-9a-f-]{36}$/i.test(client) ? client : null,
    status: status && status in statusLabels ? status : null,
  }
}
