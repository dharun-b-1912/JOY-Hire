import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { filtersFrom, reports } from './reports'

/** The one way a report leaves the app: checks the role, runs it and records who took it. Null if not allowed. */
export async function loadReport(key: string, query: URLSearchParams) {
  const me = await requireProfile()
  const report = Object.hasOwn(reports, key) ? reports[key] : null
  if (!report || !report.roles.includes(me.role)) return null
  const filters = filtersFrom(query)
  const db = await createClient()
  const table = await report.run(db, filters)
  const { error } = await db.from('export_log').insert({ report: key, params: filters })
  if (error) throw new Error(error.message)
  return { label: report.label, ...table }
}
