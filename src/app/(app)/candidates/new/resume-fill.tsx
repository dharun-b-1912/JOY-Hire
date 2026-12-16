'use client'
import { useState } from 'react'
import { card, input, label } from '@/lib/form'

/** Reads a CV on this device and fills the empty boxes of the form it sits in. Nothing is uploaded or saved. */
export function ResumeFill() {
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  async function read(e: React.ChangeEvent<HTMLInputElement>) {
    const box = e.target, file = box.files?.[0], form = box.form
    if (!file || !form) return
    setBusy(true)
    setNote({ text: 'Reading the resume…' })
    try {
      const [{ readResume }, { resumeFields }] = await Promise.all([import('@/lib/resume-text'), import('@/lib/resume-fields')])
      const { text, scanned } = await readResume(file, { onProgress: (t) => setNote({ text: `${t}…` }) })
      let filled = 0
      for (const [name, value] of Object.entries(resumeFields(text))) {
        const el = form.elements.namedItem(name)
        if (el instanceof HTMLSelectElement && name === 'is_fresher') el.value = value
        // Never overwrite what the recruiter has already typed.
        else if (el instanceof HTMLInputElement && !el.value) el.value = value
        else continue
        filled++
      }
      setNote(filled
        ? { text: `Filled in ${filled} ${filled === 1 ? 'field' : 'fields'}. Check them before you register${scanned ? ', especially numbers: this was read from a scan or photo' : ''}.` }
        : { text: 'The resume was read, but nothing new was found. Fill the form in by hand.', bad: true })
    } catch (error) {
      console.error(error)
      const message = error instanceof Error ? error.message : ''
      setNote({ text: /^(We could not|Old \.doc|This file type)/.test(message) ? message : 'This file could not be read. Try another file, or fill the form in by hand.', bad: true })
    } finally {
      setBusy(false)
      box.value = ''
    }
  }

  return (
    <div className={`${card} space-y-2`}>
      <label className={label}>Fill from a resume (PDF, Word or photo)
        <input className={`${input} py-2`} type="file" accept=".pdf,.docx,.doc,.jpg,.jpeg,.png" onChange={read} disabled={busy} />
      </label>
      <p role="status" className={`text-sm ${note?.bad ? 'text-destructive' : 'text-muted-foreground'}`}>{note?.text ?? 'Read on this device. The file is not uploaded or kept.'}</p>
    </div>
  )
}
