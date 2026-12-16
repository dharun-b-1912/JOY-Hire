import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { card, input, label } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { saveBillingSettings } from './actions'

export default async function BillingSettingsPage() {
  await requireRole('super_admin')
  const db = await createClient()
  const { data, error } = await db.from('billing_settings').select('*').maybeSingle()
  if (error) throw new Error(error.message)
  const box = 'mt-1 w-full rounded-lg border bg-white p-3 text-base font-normal'
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link className="text-sm text-primary underline" href="/settings/users">Users</Link>
        <h1 className="mt-2 text-2xl font-semibold">Billing details</h1>
        <p className="mt-1 text-sm text-muted-foreground">Printed on every invoice you issue from now on. Invoices already issued keep the details they had.</p>
      </div>
      <ActionForm key={JSON.stringify(data)} action={saveBillingSettings.bind(null, data?.id ?? null)} submit="Save" className={`${card} space-y-3`}>
        <label className={label}>Company’s legal name<input className={input} name="legal_name" defaultValue={data?.legal_name ?? ''} required /></label>
        <label className={label}>Address<textarea className={box} name="address" rows={3} defaultValue={data?.address ?? ''} required /></label>
        <label className={label}>GSTIN<input className={input} name="gstin" defaultValue={data?.gstin ?? ''} /></label>
        <label className={label}>State code (first two digits of the GSTIN, e.g. 33 for Tamil Nadu)<input className={input} name="state_code" inputMode="numeric" pattern="[0-9]{2}" maxLength={2} defaultValue={data?.state_code ?? ''} required /></label>
        <label className={label}>Usual GST %<input className={input} type="number" name="gst_percent" min="0" max="100" step="0.01" defaultValue={data?.gst_percent ?? 18} required /></label>
        <label className={label}>Bank details for payment<textarea className={box} name="bank_details" rows={3} defaultValue={data?.bank_details ?? ''} /></label>
      </ActionForm>
    </div>
  )
}
