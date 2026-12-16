import { requireProfile } from '@/lib/auth'
import { toCsv } from '@/lib/csv'
import { today } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { filtersFrom, reports } from '../reports'

export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const me = await requireProfile()
  const key = (await params).report
  const report = Object.hasOwn(reports, key) ? reports[key] : null
  if (!report || !report.roles.includes(me.role)) return new Response('Not found', { status: 404 })
  const filters = filtersFrom(new URL(request.url).searchParams)
  const db = await createClient()
  const { header, rows } = await report.run(db, filters)
  // No file leaves without a record of who took it.
  const { error } = await db.from('export_log').insert({ report: key, params: filters })
  if (error) throw new Error(error.message)
  return new Response(toCsv(header, rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${key}-${today()}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
