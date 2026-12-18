// Emails each manager the day's reminders, once a day. Called by pg_cron; needs no caller secret
// because it sends only to our own staff, at most once per day, and returns no data.
// Stays silent until SMTP_HOST, SMTP_USER and SMTP_PASS are set as function secrets.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1'
import nodemailer from 'npm:nodemailer@6.10.1'
import { digestFor, roles } from './digest.ts'
import { remindersFor } from './reminders.ts'

const reply = (body: unknown, status = 200) => Response.json(body, { status })
const india = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at)

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405)
  const host = Deno.env.get('SMTP_HOST'), user = Deno.env.get('SMTP_USER'), pass = Deno.env.get('SMTP_PASS')
  if (!host || !user || !pass) return reply({ status: 'not configured' })
  const now = new Date()
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(now))
  if (hour < 7) return reply({ status: 'too early' })
  const today = india(now)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  // The primary key lets only one call a day through.
  const claim = await db.from('reminder_runs').insert({ day: today })
  if (claim.error) return reply({ status: claim.error.code === '23505' ? 'already sent' : 'failed' }, claim.error.code === '23505' ? 200 : 500)

  let sent = 0
  try {
    const [defaults, placements, exits, cases, kyc, invoices, answers, profiles, users] = await Promise.all([
      db.from('app_defaults').select('follow_up_days').single(),
      db.from('placements').select('id, employee_name, status, joining_date, end_date, follow_ups(day, outcome, risk, at, next_date)').in('status', ['live', 'pending_approval']),
      db.from('placement_exits').select('id, placement_id, last_working_date').eq('status', 'pending'),
      db.from('replacement_cases').select('id, code, deadline').eq('status', 'open'),
      db.from('kyc_documents').select('id, candidate_id, created_at').in('status', ['pending', 'submitted', 'under_verification']),
      db.from('invoice_balances').select('id, number, due_date, outstanding').gt('outstanding', 0),
      db.from('client_responses').select('placement_id, at, placements!inner(employee_name)').is('handled_at', null),
      db.from('profiles').select('id, role').eq('is_active', true).in('role', roles),
      db.auth.admin.listUsers({ perPage: 1000 }),
    ])
    for (const r of [defaults, placements, exits, cases, kyc, invoices, answers, profiles, users]) if (r.error) throw r.error
    const reminders = remindersFor({
      callDays: defaults.data!.follow_up_days,
      placements: placements.data as never,
      exits: exits.data as never,
      cases: cases.data as never,
      kyc: kyc.data!.map((k) => ({ id: k.id, candidate_id: k.candidate_id, created: k.created_at.slice(0, 10) })),
      invoices: invoices.data as never,
      responses: (answers.data as unknown as { placement_id: string; at: string; placements: { employee_name: string } }[])
        .map((a) => ({ placement_id: a.placement_id, day: india(new Date(a.at)), name: a.placements.employee_name })),
    }, today)
    const emails = new Map(users.data.users.map((u) => [u.id, u.email]))
    const appUrl = Deno.env.get('APP_URL') ?? 'https://joyhire.joyindia.in'
    const mail = nodemailer.createTransport({ host, port: 465, secure: true, auth: { user, pass } })
    for (const p of profiles.data!) {
      const to = emails.get(p.id), digest = digestFor(p.role, reminders, today, appUrl)
      if (!to || !digest) continue
      await mail.sendMail({ from: Deno.env.get('MAIL_FROM') ?? user, to, ...digest })
      sent++
    }
  } catch (e) {
    console.error(e)
    // Nothing went out, so let the next call try again.
    if (!sent) await db.from('reminder_runs').delete().eq('day', today)
    return reply({ status: 'failed' }, 500)
  }
  await db.from('reminder_runs').update({ recipients: sent }).eq('day', today)
  return reply({ status: 'sent', recipients: sent })
})
