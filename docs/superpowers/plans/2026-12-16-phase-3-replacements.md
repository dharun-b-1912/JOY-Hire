# JOY Hire Phase 3: Replacements, follow-ups and recruiter performance — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When someone leaves early, staff can fill the place with a free replacement and track it to completion; everyone under guarantee gets scheduled follow-up calls; management sees how each recruiter is doing.

**Architecture:** A `replacement_cases` row hangs off the original placement. Each attempt is an ordinary `placements` row linked to the case, so joining approval, exits, evidence and completion are the Phase 2 code with a branch for "no fee". Day counts and follow-up due dates are computed from dates; no scheduled jobs.

**Tech Stack:** Already installed. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-16-joy-hire-design.md` (section 7, rules 8 and 10 binding); PDF spec sections 06, 07, 10.

## Global Constraints

- Branch `phase-3-replacements`, cut from `main` at `836e69c`.
- All Phase 2 Global Constraints apply unchanged (migrations via MCP, RLS + grants + audit + FK indexes on every new table, `private` definer functions behind `public` invoker wrappers, DB tests seen failing first, ledger append-only, Asia/Kolkata dates).
- Policy is the one snapshotted on the **original** placement; if it is null, `C`. Deadline is `replacement_deadline_days` of the original placement's snapshotted agreement; if null, 30. Deadline date = original exit's last working day + deadline days.
- A replacement placement never posts a `fee` or `reversal` ledger entry.
- Revenue comes back only through one `recovery` entry per case, equal to the amount reversed, after client-confirmed completion and a separate approval.
- Follow-up days: 1, 3, 7, 15, 30, 45, 60, 75, 85, 90, those inside the retention period, plus always the last day.
- UI works at 375px and 1280px, 44px touch targets, English.

## Guarantee end date of a replacement attempt

| Policy | End date | Joining allowed |
|---|---|---|
| A original window | the original placement's end date | on or before that date |
| B fresh period | joining + retention days − 1 | on or before the deadline |
| C cumulative | joining + (retention days − days already served) − 1 | on or before the deadline |

## Who can do what

| | Super Admin | Management | HR Manager | Recruiter | Accounts |
|---|---|---|---|---|---|
| See cases and day counts | all | all | all | assigned to them | all |
| Assign a recruiter, close as not filled | yes | no | yes | no | no |
| Record a replacement joining | yes | no | yes | assigned cases | no |
| Approve joining, confirm completion | yes | no | yes | no | no |
| Approve fee recovery | yes | no | yes | no | no |
| Log a follow-up | yes | no | yes | own placements | no |
| Recruiter performance | all, with money | all, with money | all, with money | hidden | hidden |

## Review Focus

1. The replacement also leaves early, then the next one too: still one fee and one reversal for the whole chain, the case reopens, served days add up. (Task 2)
2. Two replacement joinings approved for the same case at once: the second is refused. (Task 2)
3. A new hire recorded in a vacancy that has an open replacement case: approval refuses to post a second fee until HR either links it to the case or raises the headcount. (Task 2)
4. A joining date inside the previous attempt's service, or before the exit: refused, so no day is counted twice. (Task 2)
5. A follow-up whose person has since left, or whose joining date was corrected: it drops off the call list, or moves with the date. (Task 4)

---

### Task 1: Replacement cases and day counting

**Files:** migration `replacement_cases`; `tests/db/replacement_cases.sql`; `src/lib/replacement.ts`; `tests/unit/replacement.test.ts`.

**Interfaces:**
- `replacement_cases(id, code 'REP-000001', original_placement_id unique, vacancy_id, client_id, recruiter_id, policy, retention_days, deadline date, status, closed_reason text)`; status in `open | joined | completed | not_filled`.
- `placements` gains `replacement_case_id uuid` and `attempt int not null default 0`.
- A case is opened inside `private.decide_exit` in the same transaction as the reversal. Existing `left_early` placements are backfilled.
- `public.assign_replacement(p_case uuid, p_recruiter uuid) returns void`; `public.close_replacement(p_case uuid, p_reason text) returns void` (reason required; only from `open`).
- `chainDays(attempts: {joining_date: string, last_working_date: string | null}[], retentionDays: number, today: string): {served: number, vacant: number, remaining: number}`, both ends inclusive, gaps between attempts are vacant.

- [ ] **Step 1:** Failing tests. Unit, the spec's example: attempts `2027-01-01..2027-01-25`, `2027-02-05..2027-02-20`, `2027-03-01..null`, today `2027-03-01` gives `{served: 42, vacant: 18, remaining: 48}`. SQL: an approved Day 45 exit opens exactly one `open` case with deadline last day + 30; a completed exit opens none; policy null becomes `C`; recruiter sees a case only once assigned; recruiter cannot assign or close; closing without a reason is refused.
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Migration and helper.
- [ ] **Step 4:** Tests and build pass.
- [ ] **Step 5:** Commit `feat: replacement cases`.

### Task 2: Replacement joining, exit and completion

**Files:** migration `replacement_placements`; `tests/db/replacement_placements.sql`; `src/app/(app)/replacements/{page.tsx,[id]/page.tsx,actions.ts}`; modify `src/app/(app)/placements/[id]/page.tsx`.

**Interfaces:**
- `public.submit_replacement_joining(p_case uuid, p_application uuid, p_joining date, p_employee_code text) returns uuid`. No CTC. Application must be at `joining_pending` in the case's vacancy.
- `private.decide_joining`: for a row with a case, lock the case, require status `open`, set the end date from the table above, post nothing, set case `joined`. For a row without a case, raise `replacement open` if open cases for the vacancy plus live and completed placements would reach or exceed headcount.
- `private.decide_exit`: an early exit of an attempt posts nothing and sets its case back to `open`; the deadline does not move.
- `private.secure_placement`: completing an attempt posts no `secured` entry and sets its case `completed`.
- `private.correct_placement`: refused for attempts with `replacement attempt`.

- [ ] **Step 1:** Failing SQL tests: end dates for A, B and C (C after 45 days served of 90 gives joining + 44); A after the original end date and B/C after the deadline are refused; joining on or before the previous last working day is refused (RF4); second approval on one case is refused (RF2); ordinary joining into the vacancy is refused while the case is open (RF3); attempt 1 and attempt 2 both leaving leaves one `fee` and one `reversal` in the chain and the case `open` (RF1).
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Migration, then screens: Replacements list sorted by deadline with overdue flagged; case page with the chain, served / vacant / remaining, assign, "Record replacement joining", "Close as not filled".
- [ ] **Step 4:** SQL tests (including all Phase 2 files) and build pass.
- [ ] **Step 5:** Commit `feat: replacement attempts with A/B/C guarantee periods`.

### Task 3: Fee recovery

**Files:** migration `recovery`; `tests/db/recovery.sql`; modify case page, `src/app/(app)/revenue/page.tsx`.

**Interfaces:**
- `ledger_entries.kind` gains `recovery`, unique per `placement_id`. Posted against the original placement.
- `public.approve_recovery(p_case uuid, p_remarks text) returns void`: case must be `completed`; amount is minus the original's `reversal`.
- `public.revenue_summary` gains column `recovered numeric`; `net` includes it.

- [ ] **Step 1:** Failing `recovery.sql`: refused while the case is `open`, `joined` or `not_filled`; after completion posts `29988.00` and net returns to `29988.00`; second approval posts nothing; recruiter is denied.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, "Approve fee recovery" on the case page, a Recovered tile on Revenue.
- [ ] **Step 4:** Tests and build pass.
- [ ] **Step 5:** Commit `feat: approved fee recovery`.

### Task 4: Follow-ups and the call list

**Files:** migration `follow_ups`; `tests/db/follow_ups.sql`; `src/lib/follow-ups.ts`; `tests/unit/follow-ups.test.ts`; `src/app/(app)/follow-ups/{page.tsx,actions.ts}`; modify placement page.

**Interfaces:**
- `dueDays(totalDays: number): number[]`; `nextDue(p: {joining_date: string, end_date: string}, done: number[], today: string): {day: number, date: string, overdue: boolean} | null`.
- `follow_ups(id, placement_id, day int, channel in 'call'|'whatsapp'|'visit', outcome in 'working'|'no_answer'|'issue', risk in 'low'|'medium'|'high'|'critical', remarks, actor, at)`. Insert only. `no_answer` does not mark the day done.

- [ ] **Step 1:** Failing tests. Unit: `dueDays(90)` is `[1,3,7,15,30,45,60,75,85,90]`; `dueDays(48)` is `[1,3,7,15,30,45,48]`; `nextDue` moves with a corrected joining date (RF5). SQL: recruiter logs on own live placement, is denied on another's, on a `left_early` one (RF5), and Accounts is denied; no update or delete.
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Migration, helper, screens: call list grouped Overdue, Due today, Next 7 days, live placements only, high risk first, each row with a `tel:` link to the candidate's mobile and a short "Log call" form; history on the placement page.
- [ ] **Step 4:** Tests and build pass.
- [ ] **Step 5:** Commit `feat: retention follow-ups and call list`.

### Task 5: Recruiter performance

**Files:** migration `recruiter_performance`; `tests/db/recruiter_performance.sql`; `src/app/(app)/recruiter-performance/page.tsx`; modify `src/lib/nav.ts` only if roles differ from the table above.

**Interfaces:**
- `public.recruiter_performance(p_from date, p_to date) returns table(recruiter_id uuid, name text, joinings int, live int, completed int, left_early int, retention_percent numeric, secured numeric, reversed numeric, net numeric)`, `security invoker`, cohort by joining date, original placements only. `retention_percent = completed / (completed + left_early)`, null when both are 0: people still under guarantee are not failures.

- [ ] **Step 1:** Failing test: a recruiter with 2 completed, 1 left early, 1 live shows 4 joinings and `66.7`; one with only live placements shows null; a date range excluding them returns no row; a recruiter caller gets no rows.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration and page: one card or row per recruiter, date-range filter.
- [ ] **Step 4:** All `tests/db/*.sql`, `npm test` and build pass.
- [ ] **Step 5:** Commit `feat: recruiter performance`.

---

## Phase 3 is done when

- Every file in `tests/db/` reports PASSED, `npm test` and `npm run build` pass, security advisors show no new findings.
- In the browser: an early exit, a replacement that also leaves, a second replacement that completes, fee recovered, one case closed as not filled, one follow-up logged. Test records are removed afterwards.
- One independent review of the whole branch, with Critical and Important findings fixed.

## Not in this phase

Reminder emails or WhatsApp messages, dashboards, invoices, client logins (Phase 4). Recruiter incentive payouts. Registration and interview counts per recruiter (with the Phase 4 dashboards).
