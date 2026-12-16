/** CSV that Excel opens correctly. Text that Excel would run as a formula is prefixed with an apostrophe. */
export function toCsv(header: string[], rows: unknown[][]): string {
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return ''
    let s = String(v)
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',') + '\r\n').join('')
}
