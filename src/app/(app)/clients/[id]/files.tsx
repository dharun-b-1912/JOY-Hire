/* eslint-disable @next/next/no-img-element -- a private, signed-in-only file; the image optimiser cannot fetch it */
import { ActionForm } from '@/components/action-form'
import { card, input, label } from '@/lib/form'
import type { createClient } from '@/lib/supabase/server'
import { uploadClientFile } from '../actions'

export async function ClientFiles({ db, client, canEdit }: { db: Awaited<ReturnType<typeof createClient>>; client: string; canEdit: boolean }) {
  // Row-level security decides what this role sees: recruiters get the logo only.
  const { data, error } = await db.from('client_files').select('id, kind, name, at').eq('client_id', client).order('at', { ascending: false })
  if (error) throw new Error(error.message)
  const logo = data.find((f) => f.kind === 'logo')
  const agreements = data.filter((f) => f.kind === 'agreement')
  return (
    <section className={`${card} space-y-3`}>
      <h2 className="font-semibold">Logo and agreements</h2>
      {logo && <img src={`/clients/file/${logo.id}`} alt="Company logo" className="max-h-24 max-w-48 rounded border object-contain" />}
      {agreements.length === 0 && !logo && <p className="text-sm text-muted-foreground">Nothing uploaded yet.</p>}
      {agreements.map((f) => (
        <a key={f.id} className="flex min-h-11 items-center text-sm text-primary underline" href={`/clients/file/${f.id}`} target="_blank" rel="noreferrer">{f.name} · {f.at.slice(0, 10)}</a>
      ))}
      {canEdit && (
        <ActionForm key={data.length} action={uploadClientFile.bind(null, client)} submit="Upload" className="space-y-3">
          <label className={label}>What is it<select className={input} name="kind"><option value="agreement">Signed agreement</option><option value="logo">Logo (JPG or PNG)</option></select></label>
          <label className={label}>File (PDF, JPG or PNG, up to 10 MB)<input className={input} type="file" name="file" accept="application/pdf,image/jpeg,image/png" required /></label>
        </ActionForm>
      )}
    </section>
  )
}
