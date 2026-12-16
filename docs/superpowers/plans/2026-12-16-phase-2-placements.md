# JOY Hire Phase 2: Placements, retention and ledger — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** JOY staff can mark a selected candidate as joined, track them through the client's retention period, close the placement as completed or left early, and see which fees are under guarantee, secured or reversed.

**Architecture:** As in Phases 0–1. Every state change that touches money is one Postgres function: it locks the placement, changes the status and posts the ledger entry in one transaction. Days served and days remaining are computed from dates, not stored, so no scheduled job is needed.

**Tech Stack:** Already installed. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-16-joy-hire-design.md` (section 7 is binding); PDF spec sections 04, 05, 10.

## Global Constraints

- Branch `phase-2-placements`, cut from `phase-1-recruitment`.
- Migrations via Supabase MCP `apply_migration`, saved under `supabase/migrations/` with the assigned version. No database password or secret key on disk.
- DB tests in `tests/db/`, run with MCP `execute_sql`, always ending by raising `<NAME>_TESTS_PASSED` or `_FAILED`. Each is seen failing before its migration. Unit tests: `npm test`. Each task ends with `npm run build` exiting 0.
- Every new table: RLS on, `revoke all from anon, authenticated`, explicit grants, `private.audit()` trigger, indexes on foreign keys. No DELETE grants. `security definer` only in `private`, `set search_path = ''`, behind a `public` invoker wrapper.
- `fee = round(annual_ctc * fee_percent / 100, 2)` in `numeric`. GST is not included.
- Joining date is Day 1. `end_date = joining_date + retention_days - 1`. "Today" is the date in Asia/Kolkata.
- Fee %, retention days and policy are copied from `resolve_terms(..., joining_date, ...)` at approval and never re-read from the client.
- Ledger rows are never updated or deleted, by any role.
- Evidence files are served like KYC files: private bucket, through an edge function, no Storage select policy, no signed URLs.
- UI works at 375px and 1280px, 44px touch targets, white/emerald, English.

## Who can do what

| | Super Admin | Management | HR Manager | Recruiter | Accounts | Client HR |
|---|---|---|---|---|---|---|
| Placement, dates, status | read | read | read | read own | read | hidden (Phase 4) |
| CTC, fee %, fee, ledger | read | read | read | **hidden** | read | hidden |
| Record a joining / an exit (pending approval) | yes | no | yes | own vacancies | no | no |
| Approve or reject a joining / an exit | yes | no | yes | no | no | no |
| Confirm completion, with evidence | yes | no | yes | no | no | no |
| Correct a wrong joining date or CTC | yes | no | no | no | no | no |

## Review Focus

1. Approve pressed twice, or from two tabs: one placement, one fee entry, one reversal at most. (Tasks 1, 3)
2. Client's fee % or retention days changed after someone joined: that placement's fee and end date do not move. (Task 1)
3. Person left on their very last retention day: nothing is assumed. The approver must say whether the client confirms the day was completed; yes secures, no reverses. (Task 3)
4. A recruiter querying the Data API for CTC, fee or ledger rows, including on their own placements: nothing returned. (Task 1)
5. Two people approved at once for the last open position of a vacancy: the second is refused. (Task 1)

---

### Task 1: Joining, approval and the fee

**Files:** migration `placements`; `tests/db/placements.sql`; `src/app/(app)/placements/{page.tsx,[id]/page.tsx,actions.ts}`; modify `src/app/(app)/vacancies/[id]/pipeline/board.tsx`, `src/lib/stages.ts`.

**Interfaces:**
- `placements(id, code 'PLC-000001', application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, employee_code, joining_date date, end_date date, retention_days int, replacement_policy text, status, last_working_date date)`; status in `pending_approval | live | completed | left_early | rejected`. Partial unique index on `application_id` where status <> `rejected`. `employee_name` is copied because Accounts cannot read candidates.
- `placement_fees(placement_id pk, annual_ctc numeric(12,2) check > 0, fee_percent numeric(6,3), fee numeric(12,2), agreement_id, agreement_version int, gst_applicable boolean)`. Separate table so recruiters get no row.
- `ledger_entries(id, placement_id, kind, amount numeric(12,2), reverses_id, reason text, actor, at)`; kind in `fee | secured | reversal | correction`. Unique `(placement_id)` where kind = `reversal`; unique `(placement_id)` where kind = `secured`.
- `public.submit_joining(p_application uuid, p_joining date, p_annual_ctc numeric, p_employee_code text) returns uuid`: application must be in `joining_pending`; joining date not in the future.
- `public.decide_joining(p_placement uuid, p_approve boolean, p_remarks text) returns void`: locks placement and vacancy; raises `no terms` if no agreement covers the joining date, `vacancy full` if live + completed placements already equal headcount. On approval: snapshot terms, set `end_date`, post `fee`, move the application to new stage `joined`.

- [ ] **Step 1:** Failing `placements.sql`: 360000 at 8.33% gives fee `29988.00` and, joining 2026-09-01 at 90 days, `end_date = 2026-11-29`; adding new client terms afterwards changes neither (RF2); second `decide_joining` is refused and one `fee` row exists (RF1); headcount 1 refuses the second approval (RF5); recruiter reads own placement and 0 rows of `placement_fees` and `ledger_entries` (RF4); recruiter cannot approve or submit on another's vacancy; no agreement raises `no terms`; direct insert or update of all three tables is denied.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, then screens: "Record joining" on a Joining pending card; Placements list with status filter; placement page with Approve / Reject.
- [ ] **Step 4:** SQL test and build pass; record and approve one joining in the browser.
- [ ] **Step 5:** Commit `feat: placements with approved joining and fee snapshot`.

### Task 2: Retention tracker and completion

**Files:** migration `completion`; `tests/db/completion.sql`; `src/lib/retention.ts`; `tests/unit/retention.test.ts`; `src/app/(app)/retention/page.tsx`; `supabase/functions/evidence-file/index.ts`; modify placement page and actions.

**Interfaces:**
- `retentionState(p: {status, joining_date, end_date}, today: string): {label: 'live' | 'ending_soon' | 'confirmation_pending' | 'completed' | 'left_early', day: number, remaining: number}`; `ending_soon` is 7 days or fewer remaining.
- Private bucket `evidence`; `placement_evidence(id, placement_id, path, purpose, uploaded_by, at)`.
- `public.confirm_completion(p_placement uuid, p_evidence uuid, p_remarks text) returns void`: only when status is `live`, today > `end_date`, and the evidence row belongs to this placement. Posts `secured` for the current net fee.

- [ ] **Step 1:** Failing tests. Unit, joining `2026-09-01`, end `2026-11-29`: on 09-01 day 1; on 11-22 `ending_soon`; on 11-29 `ending_soon`, remaining 0; on 11-30 `confirmation_pending`. SQL: confirming before or on the end date is refused; without evidence, or with another placement's evidence, is refused; twice leaves one `secured` row; recruiter is denied.
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Migration, helper, edge function, screens: tracker grouped Waiting for confirmation, Ending this week, Live, Completed; "Confirm completion" with file upload on the placement page. Nothing completes on its own.
- [ ] **Step 4:** Tests and build pass; confirm one completion in the browser.
- [ ] **Step 5:** Commit `feat: retention tracker and confirmed completion`.

### Task 3: Early exits and reversal

**Files:** migration `exits`; `tests/db/exits.sql`; `src/app/(app)/left/page.tsx`; modify placement page and actions.

**Interfaces:**
- `placement_exits(id, placement_id, last_working_date date, reason text, status in 'pending'|'approved'|'rejected', submitted_by, decided_by, decided_at)`; one pending or approved row per placement. `placements` gains `replacement_required boolean default false` for Phase 3.
- `public.submit_exit(p_placement uuid, p_last_day date, p_reason text) returns uuid`: last day between joining date and today.
- `public.decide_exit(p_exit uuid, p_approve boolean, p_last_day_completed boolean, p_remarks text) returns void`. Outcomes when approved:
  - last day < end date: `left_early`, one `reversal` of the full fee, `replacement_required = true`.
  - last day = end date: `p_last_day_completed` is required (null raises). False as above. True: `completed`, post `secured`.
  - last day > end date, or status already `completed`: set `last_working_date`, status `completed`, no reversal; post `secured` if not yet posted.

- [ ] **Step 1:** Failing `exits.sql`: Day 45 exit posts `-29988.00` and the placement's entries sum to 0; second approval posts nothing (RF1); Day 90 with null raises, with false reverses, with true secures (RF3); exit after completion leaves the ledger unchanged; last day before joining or in the future is refused; recruiter can submit for own placement and cannot decide.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, then screens: "Record exit" and the approval form (the last-day question appears only when it applies); Left employees list with days served and reason.
- [ ] **Step 4:** SQL test and build pass; approve one early exit in the browser.
- [ ] **Step 5:** Commit `feat: early exits with single fee reversal`.

### Task 4: Revenue and negative ledger

**Files:** migration `revenue_view`; `tests/db/revenue.sql`; `src/lib/money.ts`; `tests/unit/money.test.ts`; `src/app/(app)/revenue/page.tsx`; `src/app/(app)/negative-ledger/page.tsx`.

**Interfaces:**
- `public.revenue_summary(p_from date, p_to date, p_client uuid) returns table(gross numeric, under_guarantee numeric, secured numeric, reversed numeric, net numeric)`, `security invoker`, cohort by joining date.
- `inr(amount: string | number): string`, Indian grouping.

- [ ] **Step 1:** Failing tests. Three placements of 29988 (one live, one completed, one left early) give gross 89964, under guarantee 29988, secured 29988, reversed 29988, net 59976; recruiter gets zeros. `inr(360000)` is `₹3,60,000`; `inr(-29988)` is `-₹29,988`.
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Migration, helper, two pages: Revenue (five totals, month and client filters, placements behind them) and Negative ledger (reversals with employee, client, date, reason, approver).
- [ ] **Step 4:** Tests and build pass; check both pages in the browser at 375px.
- [ ] **Step 5:** Commit `feat: revenue summary and negative ledger`.

### Task 5: Corrections

**Files:** migration `corrections`; `tests/db/corrections.sql`; modify placement page and actions.

**Interfaces:**
- `public.correct_placement(p_placement uuid, p_joining date, p_annual_ctc numeric, p_reason text) returns void`: Super Admin only, reason required, status `live` only. Recomputes end date and fee from the placement's **snapshotted** percent and retention days, and posts `correction` for the difference between new and old fee. A completed or left placement is refused.

- [ ] **Step 1:** Failing `corrections.sql`: CTC 360000 to 480000 posts `9996.00` and leaves the original `fee` row unchanged; a later early exit reverses `39984.00` (fee plus corrections, not the original fee); moving joining by 5 days moves `end_date` by 5; HR Manager is denied; blank reason is refused; completed placement is refused.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration (reversal and secured amounts become the sum of `fee` and `correction` rows), then a "Correct details" form for Super Admin showing old and new fee before saving.
- [ ] **Step 4:** All `tests/db/*.sql` and `npm test` pass; build passes; correct one placement in the browser.
- [ ] **Step 5:** Commit `feat: audited placement corrections`.

---

## Phase 2 is done when

- Every file in `tests/db/` reports PASSED, `npm test` and `npm run build` pass, security advisors show no new findings.
- The five spec acceptance cases pass in the browser: ₹29,988 fee, Day 45 exit, last-day exit, exit after completion, double submit. Test records are removed afterwards.
- One independent review of the whole branch, with Critical and Important findings fixed.
- Before real data goes in (design section 9): daily backups are on and one restore has been tested. This needs the owner's Supabase plan checked and is reported, not assumed.

## Not in this phase

Replacement attempts and A/B/C day counting, follow-ups (Phase 3). Invoices, GST/TDS, client logins, dashboard, notifications and reminders (Phase 4).
