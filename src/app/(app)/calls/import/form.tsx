'use client'
import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { card, input, label } from '@/lib/form'
import { parseCsv, parseLeads } from '@/lib/leads'
import { importLeads } from '../actions'

type Parsed = ReturnType<typeof parseLeads>

export function ImportForm({ recruiters }: { recruiters: { id: string; full_name: string }[] | null }) {
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [error, setError] = useState('')
  const [added, setAdded] = useState<number | null>(null)
  const [recruiter, setRecruiter] = useState('')
  const [pending, start] = useTransition()

  async function read(file: File | undefined) {
    setParsed(null); setError(''); setAdded(null)
    if (!file) return
    let rows: unknown[][]
    try {
      if (/\.csv$/i.test(file.name)) rows = parseCsv(await file.text())
      else if (/\.xlsx$/i.test(file.name)) rows = await (await import('read-excel-file/browser')).readSheet(file)
      else return setError('Choose an .xlsx or .csv file. An old .xls file can be opened in Excel and saved as .xlsx.')
    } catch {
      return setError('This file could not be opened. Check that it opens in Excel, or save it as CSV and try again.')
    }
    try { setParsed(parseLeads(rows)) } catch (e) { setError((e as Error).message) }
  }

  function save() {
    start(async () => {
      setError('')
      const r = await importLeads(parsed!.leads, recruiter || null)
      if ('error' in r) return setError(r.error)
      setAdded(r.added)
    })
  }

  return (
    <div className="space-y-4">
      <label className={label}>File
        <input className={`${input} py-2`} type="file" accept=".xlsx,.csv" onChange={(e) => read(e.target.files?.[0])} />
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {parsed && (
        <div className={`${card} space-y-2 text-sm`}>
          <p><b>{parsed.leads.length}</b> ready to import{parsed.duplicates > 0 && `, ${parsed.duplicates} repeated in the file`}{parsed.errors.length > 0 && `, ${parsed.errors.length} with a problem`}.</p>
          {parsed.errors.length > 0 && (
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-muted-foreground">
              {parsed.errors.slice(0, 50).map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
        </div>
      )}
      {parsed && parsed.leads.length > 0 && added === null && (
        <>
          {recruiters && (
            <label className={label}>Assign them to
              <select className={input} value={recruiter} onChange={(e) => setRecruiter(e.target.value)}>
                <option value="">Nobody yet</option>
                {recruiters.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
              </select>
            </label>
          )}
          <Button className="h-11" disabled={pending} onClick={save}>{pending ? 'Importing…' : `Import ${parsed.leads.length}`}</Button>
        </>
      )}
      {added !== null && parsed && (
        <p role="status" className="text-sm text-primary">
          {added} added{parsed.leads.length > added && `, ${parsed.leads.length - added} were already in the call queue`}. <Link className="underline" href="/calls">Open the call queue</Link>
        </p>
      )}
    </div>
  )
}
