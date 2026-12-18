/** Report rows as spreadsheet cells. Numbers stay numbers; everything else is plain text, never a formula. */
export function toSheet(header: string[], rows: unknown[][]) {
  return [
    header.map((value) => ({ value, type: String, fontWeight: 'bold' as const })),
    ...rows.map((r) => r.map((v) => (v === null || v === undefined ? null : typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String }))),
  ]
}
