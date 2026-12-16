/** How late an unpaid invoice is, for the outstanding-by-age table. Dates are YYYY-MM-DD. */
export function ageBucket(due: string, today: string) {
  const late = Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000)
  if (late <= 0) return 'Not yet due'
  if (late <= 30) return '1–30 days'
  if (late <= 60) return '31–60 days'
  if (late <= 90) return '61–90 days'
  return 'Over 90 days'
}

/** Whether to offer a placement for invoicing. public.issue_invoice makes the real decision. */
export function isBillable(p: { status: string; attempt: number; invoiceOn: string; fee: number; recovered: boolean; lines: { amount: number; gstPercent: number; credited: number }[] }) {
  if (p.attempt !== 0 || !(p.fee > 0)) return false
  const statusOk = p.status === 'completed' || (p.status === 'live' && p.invoiceOn === 'joining') || (p.status === 'left_early' && p.recovered)
  return statusOk && p.lines.every((l) => Math.round(l.credited * 100) >= Math.round(l.amount * (100 + l.gstPercent)))
}
