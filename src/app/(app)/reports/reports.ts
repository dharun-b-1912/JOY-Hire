import type { AppRole } from '@/lib/roles'
import { today } from '@/lib/form'
import type { createClient } from '@/lib/supabase/server'
import { statusLabels } from '../placements/labels'

type Db = Awaited<ReturnType<typeof createClient>>
export type Filters = { from: string | null; to: string | null; client: string | null; status: string | null }
type Table = { header: string[]; rows: unknown[][] }

const people: AppRole[] = ['super_admin', 'management', 'hr_manager']
const money: AppRole[] = ['super_admin', 'management', 'accounts']

// The API returns at most 1,000 rows a request; a silently short export would be worse than a slow one.
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (;;) {
    const { data, error } = await page(out.length, out.length + 999)
    if (error) throw new Error(error.message)
    const rows = data as T[]
    if (rows.length === 0) return out
    out.push(...rows)
  }
}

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
      const rows = await all<{ at: string; day: number; channel: string; outcome: string; risk: string; remarks: string | null; placements: Who }>((a, b) => {
        let q = db.from('follow_ups').select('at, day, channel, outcome, risk, remarks, placements!inner(code, employee_name, client_id, clients(name))')
        if (f.client) q = q.eq('placements.client_id', f.client)
        return q.order('at').order('id').range(a, b)
      })
      return {
        header: ['Date', 'Code', 'Employee', 'Client', 'Day', 'Channel', 'Outcome', 'Risk', 'Remarks'],
        rows: rows.filter((r) => within(india(r.at), f))
          .map((r) => [india(r.at), r.placements.code, r.placements.employee_name, r.placements.clients?.name, r.day, r.channel, r.outcome, r.risk, r.remarks]),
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
        header: ['Case', 'Opened', 'Client', 'Who left', 'Placement', 'Deadline', 'Status', 'Closing note'],
        rows: rows.filter((r) => within(india(r.created_at), f))
          .map((r) => [r.code, india(r.created_at), r.clients?.name, r.placements?.employee_name, r.placements?.code, r.deadline, r.status, r.closed_reason]),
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
    run: async (db, f) => {
      const by = new Map<string, { name: string; live: number; completed: number; left_early: number }>()
      for (const p of await placements(db, f)) {
        if (p.attempt !== 0 || !within(p.joining_date, f)) continue
        if (p.status !== 'live' && p.status !== 'completed' && p.status !== 'left_early') continue
        const row = by.get(p.client_id) ?? { name: p.clients?.name ?? '', live: 0, completed: 0, left_early: 0 }
        row[p.status]++
        by.set(p.client_id, row)
      }
      return {
        header: ['Client', 'Joinings', 'Under guarantee', 'Completed', 'Left early', 'Retention %'],
        rows: [...by.values()].map((r) => [r.name, r.live + r.completed + r.left_early, r.live, r.completed, r.left_early, r.completed + r.left_early ? Math.round((100 * r.completed) / (r.completed + r.left_early)) : null]),
      }
    },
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
