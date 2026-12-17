'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { friendly, text, type Result } from '@/lib/form'
import { istToIso, type Lead } from '@/lib/leads'
import { normalizeMobile } from '@/lib/phone'
import { createClient } from '@/lib/supabase/server'

const uuid = /^[0-9a-f-]{36}$/i

export async function importLeads(leads: Lead[], recruiter: string | null): Promise<{ added: number } | { error: string }> {
  const me = await requireRole('super_admin', 'hr_manager', 'recruiter')
  if (!Array.isArray(leads) || leads.length === 0) return { error: 'There is nobody to import.' }
  if (leads.length > 2000) return { error: 'Import up to 2,000 people at a time. Split the file and try again.' }
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null)
  const rows = []
  for (const l of leads) {
    const full_name = s(l?.full_name), mobile = normalizeMobile(String(l?.mobile ?? ''))
    if (!full_name || !mobile) return { error: 'One of the rows has no name or no valid mobile number. Choose the file again.' }
    rows.push({ full_name, mobile, job_role: s(l.job_role), location: s(l.location), language: s(l.language), source: s(l.source),
      recruiter_id: me.role === 'recruiter' ? me.id : recruiter && uuid.test(recruiter) ? recruiter : null })
  }
  // One statement, so a failure imports nobody rather than half the file.
  const { data, error } = await (await createClient()).from('call_leads').upsert(rows, { onConflict: 'mobile', ignoreDuplicates: true }).select('id')
  if (error) return { error: friendly(error) }
  revalidatePath('/calls')
  return { added: data.length }
}

export async function assignLeads(_: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const ids = f.getAll('lead').map(String).filter((id) => uuid.test(id))
  if (ids.length === 0) return { error: 'Tick the people to assign first.' }
  const to = text(f, 'recruiter_id')
  if (!to || (to !== 'nobody' && !uuid.test(to))) return { error: 'Choose who to assign them to.' }
  const { error } = await (await createClient()).from('call_leads').update({ recruiter_id: to === 'nobody' ? null : to }).in('id', ids)
  if (error) return { error: friendly(error) }
  revalidatePath('/calls')
  return { ok: Date.now(), message: ids.length === 1 ? '1 person updated.' : `${ids.length} people updated.` }
}

export async function saveCall(lead: string, call: string | null, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'recruiter')
  const submit = f.get('draft') !== 'on'
  const outcome = text(f, 'outcome'), remarks = text(f, 'remarks'), link = text(f, 'recording_url')
  const followUp = istToIso(text(f, 'follow_up'))
  if (submit && !outcome) return { error: 'Choose what happened on the call.' }
  if (submit && !remarks) return { error: 'Write a line about what they said.' }
  if (submit && (outcome === 'callback' || outcome === 'interview_scheduled') && !followUp) return { error: 'Set the next call date and time.' }
  if (link && !link.startsWith('https://')) return { error: 'The recording link must start with https://' }
  const minutes = text(f, 'duration')
  const { error } = await (await createClient()).rpc('save_call', {
    p_lead: lead, p_call: call, p_submit: submit, p_mode: text(f, 'mode') ?? 'phone', p_outcome: outcome, p_round: Number(f.get('round')) || 1,
    p_duration: minutes ? Math.round(Number(minutes)) : null, p_remarks: remarks, p_follow_up: followUp, p_recording: link,
    p_permission: f.get('permission') === 'on',
  })
  if (error) return { error: friendly(error) }
  revalidatePath('/calls', 'layout')
  if (submit) redirect('/calls')
  return { message: 'Draft saved. It is under My calls too.' }
}

export async function reopenLead(id: string): Promise<Result> {
  await requireRole('super_admin', 'hr_manager')
  const { error } = await (await createClient()).from('call_leads').update({ status: 'new' }).eq('id', id).select('id').single()
  if (error) return { error: friendly(error) }
  revalidatePath('/calls', 'layout')
  return { message: 'Calling is open again.' }
}

export async function auditCall(id: string, _: Result, f: FormData): Promise<Result> {
  await requireRole('super_admin', 'hr_manager', 'auditor')
  const verdict = text(f, 'verdict'), feedback = text(f, 'feedback')
  if (!verdict) return { error: 'Choose a decision.' }
  if (!feedback) return { error: 'Write feedback for the recruiter.' }
  const { error } = await (await createClient()).rpc('audit_call', { p_call: id, p_verdict: verdict, p_checks: f.getAll('check').map(String), p_feedback: feedback })
  if (error) return { error: error.code === '42501' ? 'This call cannot be audited by you: it is your own call, or someone has already audited it.' : friendly(error) }
  revalidatePath('/calls', 'layout')
  return null
}
