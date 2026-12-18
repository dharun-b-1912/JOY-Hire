'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { toCsv } from '@/lib/csv'
import { card, input, label } from '@/lib/form'
import { normalizeMobile } from '@/lib/phone'
import type { OpenVacancy, screenResume } from '@/lib/resume-batch'
import { importLeads } from '../calls/actions'
import { saveResumes } from './actions'

type Row = ReturnType<typeof screenResume> & { key: number; file: string; scanned: boolean; picked: boolean }

const duration = (m: number) => [m >= 12 ? `${Math.floor(m / 12)} yr` : '', m % 12 || m === 0 ? `${m % 12} mo` : ''].filter(Boolean).join(' ')
const usable = (r: Row) => !!r.fields.full_name?.trim() && !!normalizeMobile(r.fields.mobile ?? '')

export function ResumeScreen({ vacancies, today }: { vacancies: OpenVacancy[]; today: string }) {
  const [rows, setRows] = useState<Row[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const picked = rows.filter((r) => r.picked && usable(r))

  async function read(e: React.ChangeEvent<HTMLInputElement>) {
    const box = e.target, files = [...(box.files ?? [])]
    if (files.length === 0) return
    if (files.length > 100) { setNote('Choose up to 100 files at a time.'); box.value = ''; return }
    setBusy(true)
    setFailed([])
    const [{ readResume }, { screenResume }] = await Promise.all([import('@/lib/resume-text'), import('@/lib/resume-batch')])
    let done = 0
    // One at a time: reading scans is heavy for a phone or an old computer.
    for (const file of files) {
      setNote(`Reading ${++done} of ${files.length}: ${file.name}`)
      try {
        const { text, scanned } = await readResume(file)
        const row = { ...screenResume(text, vacancies, today), key: Date.now() + done, file: file.name, scanned }
        setRows((all) => [...all, { ...row, picked: true }])
      } catch (error) {
        console.error(error)
        setFailed((all) => [...all, file.name])
      }
    }
    setNote(`Read ${files.length} ${files.length === 1 ? 'file' : 'files'}. Check names and numbers before you save.`)
    setBusy(false)
    box.value = ''
  }

  const change = (key: number, field: string, value: string) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, fields: { ...r.fields, [field]: value } } : r)))

  async function run(work: () => Promise<string>) {
    setBusy(true)
    try { setNote(await work()) }
    catch (error) { console.error(error); setNote('That did not work. Check your connection and try again.') }
    setBusy(false)
  }

  const save = () => run(async () => {
    const r = await saveResumes(picked.map(({ fields, jobs }) => ({ fields, jobs })))
    if ('error' in r) return r.error
    const had = picked.length - r.added
    return `${r.added} saved as candidates.${had ? ` ${had} already on file.` : ''}`
  })

  const queue = () => run(async () => {
    const r = await importLeads(picked.map(({ fields, match }) => ({
      full_name: fields.full_name, mobile: fields.mobile, job_role: match?.designation ?? fields.previous_designation ?? null,
      location: fields.state ?? null, language: fields.languages ?? null, source: 'Resume',
    })), null)
    if ('error' in r) return r.error
    const had = picked.length - r.added
    return `${r.added} added to the call queue.${had ? ` ${had} were already in it.` : ''}`
  })

  function download() {
    const csv = toCsv(
      ['File', 'Name', 'Mobile', 'Email', 'Qualification', 'Skills', 'Last employer', 'Last role', 'Employers', 'Experience (months)', 'Average stay (months)', 'Longest gap (months)', 'Stability', 'Best vacancy', 'Why'],
      rows.map(({ file, fields: f, career: c, match }) => [file, f.full_name, f.mobile, f.email, f.qualification, f.skills, f.previous_employer, f.previous_designation,
        c.employers, c.months, c.average, c.longestGap, c.stability, match?.label, match?.reasons.join('; ')]),
    )
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    Object.assign(document.createElement('a'), { href: url, download: `resumes-${today}.csv` }).click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className={`${card} space-y-2`}>
        <label className={label}>Choose resumes (PDF, Word or photo)
          <input className={`${input} py-2`} type="file" multiple accept=".pdf,.docx,.doc,.jpg,.jpeg,.png" onChange={read} disabled={busy} />
        </label>
        <p className="text-sm text-muted-foreground">Read on this device. The files are not uploaded or kept.</p>
      </div>
      <p role="status" className="text-sm">{note}</p>
      {failed.length > 0 && <p role="alert" className="text-sm text-destructive">Could not read: {failed.join(', ')}. Try a clearer copy, or add them by hand.</p>}
      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={save} disabled={busy || picked.length === 0}>Save {picked.length} as candidates</Button>
            <Button type="button" variant="outline" onClick={queue} disabled={busy || picked.length === 0}>Add {picked.length} to call queue</Button>
            <Button type="button" variant="outline" onClick={download} disabled={busy}>Download for Excel</Button>
          </div>
          {rows.map((r) => (
            <div key={r.key} className={`${card} space-y-3 !p-3 text-sm`}>
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5" checked={r.picked && usable(r)} disabled={!usable(r)}
                  onChange={(e) => setRows((all) => all.map((x) => (x.key === r.key ? { ...x, picked: e.target.checked } : x)))} />
                <span className="min-w-0 truncate font-medium">{r.file}{r.scanned && <span className="font-normal text-amber-700"> · read from a scan, check the numbers</span>}</span>
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={label}>Name<input className={input} value={r.fields.full_name ?? ''} onChange={(e) => change(r.key, 'full_name', e.target.value)} /></label>
                <label className={label}>Mobile<input className={input} inputMode="tel" value={r.fields.mobile ?? ''} onChange={(e) => change(r.key, 'mobile', e.target.value)} /></label>
              </div>
              {!usable(r) && <p className="text-destructive">Add a name and a 10-digit mobile number to save this person.</p>}
              <p>
                <b>{r.career.stability}</b>
                {r.career.months > 0 && ` · ${duration(r.career.months)} experience`}
                {r.career.employers > 0 && ` · ${r.career.employers} ${r.career.employers === 1 ? 'employer' : 'employers'}, average ${duration(r.career.average ?? 0)}`}
                {r.career.longestGap >= 3 && ` · ${duration(r.career.longestGap)} gap`}
              </p>
              {r.jobs.length > 0 && (
                <ul className="list-disc pl-5 text-muted-foreground">
                  {r.jobs.map((j, i) => <li key={i}>{j.title}, {j.employer} ({j.start.slice(0, 7)} to {j.end ? j.end.slice(0, 7) : 'now'})</li>)}
                </ul>
              )}
              <p>{r.match ? <>Best vacancy: <b>{r.match.label}</b> <span className="text-muted-foreground">({r.match.reasons.join(', ')})</span></> : <span className="text-muted-foreground">No open vacancy matches.</span>}</p>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
