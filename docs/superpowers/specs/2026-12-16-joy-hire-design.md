# JOY Hire: design

Status: **approved** (16 Dec 2026)

Sources: *JOY HR Consulting Application Development Specification v1.0* (15 Dec 2026, "the spec") and the earlier prototype chat (https://claude.ai/share/1717638b-6883-4dbf-ae9c-50328f4505bc). The spec remains the reference for field lists, statuses and report lists. This document says how we build it, and wins where the two differ.

## 1. Intent

JOY places candidates with client companies for a consulting fee that is at risk until the person has stayed for the client's retention period. Today there is no proper system for this. JOY Hire is one web app where staff run recruitment, track every placement through retention, and always know which money is secured, which is at risk and which has been reversed.

## 2. Goals, non-goals, anti-goals

**Goals**
- Everything in the spec, delivered in phases (section 9), usable after Phase 2.
- Fee %, retention days and replacement policy vary by client (and by department within a client). Defaults: 8.33%, 90 days.
- Works well on phone, tablet and desktop. White, emerald and dark-green design.

**Non-goals for Phases 0–4**
- Native mobile app, WhatsApp, Exotel calling, payroll link, AI resume reading (all Phase 5).
- Statutory accounting. The ledger is operational; Tally or similar stays the book of record.

**Anti-goals** (failure even if the screens work)
- A user seeing another client's data, or a KYC document they have no right to.
- A fee reversed twice, or a ledger entry edited or deleted.
- Changing a client's terms silently changing the fee or dates of an existing placement.

## 3. Constraints

- Database: the existing Supabase project `pfubogygtpfleigqnkqt` (empty as of 16 Dec 2026).
- Currency INR. All business dates are calendar dates in Asia/Kolkata.
- Personal data is covered by India's DPDP Act 2023: record consent and purpose, support deletion requests.

## 4. Approaches considered

| Approach | Trade-off |
|---|---|
| **A. Next.js + Supabase (chosen)** | One app, one backend service. Differs from the spec's recommended NestJS + AWS. |
| B. NestJS + AWS | Matches the spec's stack. Much more to build, host and pay for. |
| C. Extend the Claude prototype | Fastest to see. No real access control, unsafe for KYC and money. |

A was picked on 16 Dec 2026.

## 5. Architecture

- **App:** Next.js (App Router, TypeScript), Tailwind + shadcn/ui. No separate API server.
- **Data:** Supabase Postgres. Schema changes only through migration files in the repo.
- **Access:** Supabase Auth, staff and client users by invite only, TOTP MFA for Super Admin, Management and Accounts is switched off for now (user decision, 16 Dec 2026). Permissions are enforced by Postgres row-level security; hiding a menu is never the control.
- **Money and state changes** (approve joining, confirm completion, approve exit, post adjustment) are Postgres functions, so the status change, ledger entry and audit record commit together or not at all.
- **Documents:** private Supabase Storage buckets, opened through short-lived signed URLs issued server-side, each view logged. Only the last 4 digits of identity numbers are stored as fields.
- **Scheduled work:** `pg_cron` for reminders and overdue flags. Email through one provider, chosen in Phase 4.
- **Exports:** Excel and PDF generated server-side, each export logged.

## 6. Roles

| Role | Sees | Can do |
|---|---|---|
| Super Admin | Everything | Users, settings, approve corrections |
| Management | All clients, dashboards, MIS | Read only |
| HR Manager | All operational data | Allocate vacancies; approve placements and exits; assign replacements |
| Recruiter | All candidates; vacancies and placements assigned to them | Register, upload KYC, move pipeline, log follow-ups, submit exits |
| Accounts | Placements, ledger, invoices; no KYC files | Invoices, receipts, TDS/GST, credit notes, refunds |
| Client HR | Own company's placements only; no KYC files, no recruiter or internal revenue data | Confirm joining, employment, exit, completion; request replacement |

## 7. Core rules

1. **Terms resolution:** department override, else branch override, else job-category override, else the client's current agreement. The result (fee %, retention days, policy, agreement version) is copied onto the placement at joining and never recalculated from the client record.
2. **Fee:** `annual CTC × fee% / 100`, in `numeric`, rounded half-up to paise. GST is separate. ₹3,60,000 at 8.33% = ₹29,988.
3. **Clock:** joining date is Day 1. End date = joining date + retention days − 1.
4. **Ledger:** append-only. Approving a joining posts the gross fee as *under guarantee*. Client-confirmed completion moves it to *secured*. An approved early exit posts one negative entry linked to the original. A unique constraint allows one reversal per original fee.
5. **Completion:** never automatic. When the end date has passed, the placement waits in "confirmation pending" until the client confirms the last day was completed. An exit on the last day is decided by that confirmation.
6. **Exit after completion:** changes employment status only. No reversal.
7. **No-show:** never joined, so no fee and no reversal.
8. **Replacements:** every attempt links to the original assignment. A replacement creates no new original fee. Policy A keeps the original end date, B starts a new period per attempt, C sums non-overlapping service days and excludes vacant days. Revenue is restored only by an explicit, approved recovery entry.
9. **Corrections** (wrong joining date, wrong CTC): Super Admin approval, posted as compensating entries, with a reason. Nothing is overwritten.
10. **Follow-ups:** days 1, 3, 7, 15, 30, 45, 60, 75, 85, 90, keeping those inside the retention period, plus always one on the last day.

## 8. Main screens

Sidebar on desktop, bottom bar plus menu on phones, filtered by role:

- **Operations:** Dashboard, Clients, Vacancies (grouped by client and department), Candidates & KYC, Interviews, Placements
- **Retention:** Retention tracker, Follow-ups, Left employees, Replacements
- **Finance:** Revenue, Negative ledger, Invoices & collections
- **Management:** Recruiter performance, Reports, Notifications, Settings
- **Client portal:** own placements and pending confirmations only

## 9. Phases

Each phase gets its own implementation plan and is accepted before the next starts.

| Phase | Scope | Accepted when |
|---|---|---|
| 0 | Schema base, auth, roles, RLS, audit log, app shell | Automated tests prove each role's access, including client isolation |
| 1 | Clients and agreements, vacancies, candidates, KYC, pipeline, interviews | A candidate goes from Registered to Selected, with documents verified |
| 2 | Placements, retention clock, confirmation, exits, ledger | Spec acceptance tests pass: ₹29,988 fee, Day 45 exit, last-day exit, exit after completion, double submit. Staff confirm completion on the client's behalf until the portal exists, with evidence attached |
| 3 | Replacements A/B/C, follow-ups, tele-calling queue, recruiter KPIs | Spec example gives 42 served, 18 vacant, 48 remaining |
| 4 | Invoices, GST/TDS, credit notes, client portal, dashboards, reports, email alerts, scheduled MIS | Accounts closes one real month in it |
| 5 | Resume reading, talent master, redeploy pool, WhatsApp, Exotel, payroll link, mobile app | Scoped one feature at a time |

Deliverables listed in the spec (deployment guide, user manual, sample data, automated tests) grow with each phase. Daily backups and one tested restore are required before real data goes in at the end of Phase 2.

## 10. Open business decisions

These do not block Phases 0 or 1. They are configuration, never hard-coded.

| Decision | Needed before |
|---|---|
| Invoice at joining or after completion | Phase 2 |
| Default replacement policy (A, B or C), replacement deadline, recovery conditions | Phase 3 |
| What happens when no replacement is found | Phase 3 |
| Refund vs credit note rules; GST/TDS treatment, confirmed with accounts | Phase 4 |
| Payroll product and whose payroll it is | Phase 5 |

## 11. Calls made while writing this (please check)

1. **JOY is the only consulting organisation using the app.** Clients have branches; we do not build for selling this to other consultancies.
2. **Fresh start.** No data is migrated from the prototype. If it holds real records you want, say so and an import is added to Phase 1.
3. **Client HR logins come in Phase 4.** Until then staff record the client's confirmation and attach the email or letter.
4. **Recruiters see the whole candidate list** (so duplicates are caught and people can be reused) but only their own placements.
5. **English only**, at launch.

## 12. Left to the builder

Table and column design, folder structure, component choices, test tooling, hosting target (Vercel or the existing Hostinger account, settled before first deploy), email provider.
