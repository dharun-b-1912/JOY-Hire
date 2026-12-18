import writeXlsxFile from 'write-excel-file/node'
import { toCsv } from '@/lib/csv'
import { today } from '@/lib/form'
import { toSheet } from '@/lib/xlsx'
import { loadReport } from '../load'

export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const key = (await params).report
  const query = new URL(request.url).searchParams
  const report = await loadReport(key, query)
  if (!report) return new Response('Not found', { status: 404 })
  const excel = query.get('format') === 'xlsx'
  const body = excel
    ? new Uint8Array(await writeXlsxFile(toSheet(report.header, report.rows)).toBuffer())
    : toCsv(report.header, report.rows)
  return new Response(body, {
    headers: {
      'Content-Type': excel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${key}-${today()}.${excel ? 'xlsx' : 'csv'}"`,
      'Cache-Control': 'no-store',
    },
  })
}
