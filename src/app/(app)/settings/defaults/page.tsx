import Link from 'next/link'
import { ActionForm } from '@/components/action-form'
import { requireRole } from '@/lib/auth'
import { input, label } from '@/lib/form'
import { createClient } from '@/lib/supabase/server'
import { saveDefaults } from './actions'

export default async function DefaultsPage() {
  await requireRole('super_admin')
  const { data, error } = await (await createClient()).from('app_defaults').select('fee_percent, retention_days, follow_up_days, incentive_percent').single()
  if (error) throw new Error(error.message)
  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link href="/settings/users" className="text-sm text-primary underline">Users</Link>
        <h1 className="mt-1 text-2xl font-semibold">Defaults</h1>
      </div>
      <ActionForm action={saveDefaults} submit="Save defaults" className="space-y-4">
        <label className={label}>Fee % of annual CTC, for a new client<input className={input} name="fee_percent" type="number" step="0.001" min="0" max="100" defaultValue={Number(data.fee_percent)} required /></label>
        <label className={label}>Guarantee days, for a new client<input className={input} name="retention_days" type="number" min="1" max="3650" defaultValue={data.retention_days} required /></label>
        <label className={label}>Follow-up call days after joining<input className={input} name="follow_up_days" defaultValue={data.follow_up_days.join(', ')} required /></label>
        <label className={label}>Recruiter incentive, % of secured fees<input className={input} name="incentive_percent" type="number" step="0.001" min="0" max="100" defaultValue={Number(data.incentive_percent)} required /></label>
        <p className="text-sm text-muted-foreground">Fee and guarantee days only fill in the form when you set a client’s first terms; saved terms do not change. Call days apply to everyone still under guarantee, and the last day is always called.</p>
      </ActionForm>
    </div>
  )
}
