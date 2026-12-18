import { notFound } from 'next/navigation'
import { today } from '@/lib/form'
import { PrintButton } from '../../../invoices/print-button'
import { loadReport } from '../../load'

export default async function PrintReportPage({ params, searchParams }: { params: Promise<{ report: string }>; searchParams: Promise<Record<string, string>> }) {
  const report = await loadReport((await params).report, new URLSearchParams(await searchParams))
  if (!report) notFound()
  return (
    <div className="space-y-4">
      <style>{'@page { size: A4 landscape; margin: 10mm }'}</style>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{report.label} <span className="text-sm font-normal text-muted-foreground">as on {today()}</span></h1>
        <div className="print:hidden"><PrintButton /></div>
      </div>
      {report.rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing matches these filters.</p>}
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border text-left text-xs print:text-[8px]">
          <thead><tr>{report.header.map((h) => <th key={h} className="border p-1.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{report.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="border p-1.5">{v === null || v === undefined ? '' : String(v)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  )
}
