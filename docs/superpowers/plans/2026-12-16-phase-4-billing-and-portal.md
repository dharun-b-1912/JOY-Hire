# JOY Hire Phase 4: Dashboard, reminders, billing, reports and client logins — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** JOY opens the app and sees what needs doing today, Accounts bills clients and closes a month in it, and a client's HR can sign in to see their own placements and answer confirmations.

**Architecture:** Dashboard, reminders and reports are read-only queries under the existing row-level security; reminders are computed from dates, no scheduled jobs. Billing is four new tables written only through definer functions, like the ledger. Client users get **no** select policy on any existing table: the portal reads through definer functions that return a fixed list of safe columns.

**Tech Stack:** Already installed. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-16-joy-hire-design.md`; PDF spec sections 01, 02, 07, 08, 10.

## Decisions for approval

These are defaults. Change any of them before the build starts.

1. **When a fee can be invoiced** is set per client: at joining (default) or after completion.
2. **GST** is 18% by default and editable on each invoice; CGST + SGST when the client's GSTIN has JOY's state code, otherwise IGST. **TDS** is entered with each receipt. Accounts must confirm both against one real invoice before first use.
3. **Someone leaves after being invoiced:** Accounts issues a credit note. If the client had already paid, Accounts chooses "adjust against future invoices" or "refund" and records it. Nothing is created automatically.
4. **A client's answer never moves money.** Client HR says "joined / still working / left on this date / completed"; it lands in front of JOY's HR, who approves it through the existing screens. The client's answer can be attached as the evidence.
5. **Reminders are in the app.** Email alerts and the scheduled MIS email wait until the app is hosted and there is a sending address and provider. They are not in this plan.
6. **Exports are CSV** (opens in Excel), and PDF is the browser's Print → Save as PDF. No export library.

## Global Constraints

- Branch `phase-4-billing-and-portal`, cut from `main` at `6377b71`.
- All Phase 3 Global Constraints on migrations, RLS, grants, audit, FK indexes, definer/invoker split, DB tests seen failing first, and Asia/Kolkata dates apply unchanged.
- Money is `numeric(12,2)`, rounded half-up to paise. Invoicing and collections never write to `ledger_entries`.
- Issued invoices, receipts and credit notes are never edited or deleted. A mistake is corrected with a credit note or a reversing receipt.
- Invoice numbers are consecutive per Indian financial year (1 Apr–31 Mar), format `JOY/26-27/0001`, at most 16 characters.
- UI works at 375px and 1280px, 44px touch targets, English.

## Who can do what

| | Super Admin | Management | HR Manager | Recruiter | Accounts | Client HR |
|---|---|---|---|---|---|---|
| Dashboard, people and placement numbers | all | all | all | own | all | no |
| Dashboard, money numbers | yes | yes | no | no | yes | no |
| Reminders | all | all | all | own | billing only | no |
| See invoices, receipts, credit notes | yes | yes | no | no | yes | no |
| Issue invoices, record receipts, credit notes, refunds | yes | no | no | no | yes | no |
| Reports: people and placements | yes | yes | yes | no | no | no |
| Reports: money | yes | yes | no | no | yes | no |
| Invite a client user | yes | no | no | no | no | no |
| Portal: placements, confirmations, replacement request | no | no | no | no | no | own company |

## Review Focus

1. Double-click on "Issue invoice", or two Accounts users billing the same placement at once: one invoice, no gap in the numbering. (Task 3)
2. Receipt + TDS larger than what is outstanding, or a credit note larger than the invoice: refused. (Task 4)
3. A client user calling the database directly with their own token, for another client's id, KYC, CTC of other companies, recruiter names or the ledger: nothing comes back. (Task 6)
4. A client user who is deactivated, or whose client is made inactive, while still signed in: loses access on the next request. (Task 6)
5. A CSV cell starting with `=`, `+`, `-` or `@` (a candidate name typed by someone): escaped so Excel does not run it as a formula. (Task 5)

---

### Task 1: Dashboard

**Files:** migration `dashboard`; `tests/db/dashboard.sql`; `src/app/(app)/dashboard/page.tsx`.

**Interfaces:** `public.dashboard_summary(p_from date, p_to date, p_client uuid)`, invoker, returning placement counts (pending, live, completed, left early), open vacancies, open replacements and overdue replacements. Money comes from the existing `revenue_summary`.

- [ ] Write the DB test: fixed fixture gives exact counts; a recruiter gets only their own; date and client filters apply. Run it, see it fail.
- [ ] Add the function; test reports `DASHBOARD_TESTS_PASSED`.
- [ ] Build the page: count cards linking to the existing lists, money cards for money roles only, guarantees ending in the next 30 days, client and date filters.
- [ ] Check in the browser at 375px and 1280px. Commit.

### Task 2: Reminders

**Files:** `src/lib/reminders.ts`; `tests/unit/reminders.test.ts`; `src/app/(app)/notifications/page.tsx`.

**Interfaces:** `remindersFor(input, today: string): Reminder[]` where `Reminder = { kind, title, href, due: string, overdue: boolean }`. Kinds: guarantee ending (30, 15, 7, 3, 1 days), confirmation pending, follow-up due, joining awaiting approval, exit awaiting approval, replacement deadline near or passed, KYC awaiting verification, high or critical retention risk.

- [ ] Unit tests with a fixed `today`: each kind appears on its boundary day and not the day before; overdue sorts first; someone who has left produces no guarantee or follow-up reminder. See them fail.
- [ ] Implement; `npm test` green.
- [ ] Build the page from rows the signed-in user can already read; show the count on the dashboard.
- [ ] Browser check as above. Commit. (Invoice-due reminders are added in Task 4.)

### Task 3: Invoices

**Files:** migration `invoices`; `tests/db/invoices.sql`; `src/app/(app)/invoices/{page.tsx,new/page.tsx,[id]/page.tsx,actions.ts}`; `src/app/(app)/settings/` (JOY's billing details); client form (invoice timing).

**Interfaces:**
- `clients.invoice_on text not null default 'joining'`, `joining | completion`.
- `billing_settings` single row: legal name, address, GSTIN, state code, bank details, default GST %.
- `invoices(id, number unique, client_id, issue_date, due_date, gst_percent, taxable, cgst, sgst, igst, total)`; `invoice_items(invoice_id, placement_id, amount)`.
- `public.issue_invoice(p_client uuid, p_placements uuid[], p_issue date, p_gst_percent numeric) returns uuid`. Amount per item is the placement's current fee; due date is issue date + the agreement's `credit_days`, else 30. One placement or many (the consolidated monthly invoice).

- [ ] DB tests: ₹29,988 at 18% intra-state gives 2,698.92 + 2,698.92 and total 35,385.84; inter-state gives IGST 5,397.84; numbering restarts on 1 April; refused for a placement already on an uncredited invoice, a replacement attempt, another client's placement, a left-early placement, and a live one when the client invoices on completion; recruiter and HR cannot issue or read. See them fail.
- [ ] Migration; test reports `INVOICE_TESTS_PASSED`.
- [ ] Screens: ready-to-invoice list grouped by client, issue form, printable invoice.
- [ ] Browser check, including print preview. Commit.

### Task 4: Receipts, TDS, credit notes and refunds

**Files:** migration `collections`; `tests/db/collections.sql`; `src/app/(app)/invoices/**`; `src/lib/reminders.ts`.

**Interfaces:**
- `receipts(id, invoice_id, received_on, amount, tds, reference, reverses_id)`, `credit_notes(id, number, invoice_id, placement_id, issue_date, total, reason, settlement)` with settlement `reduce_due | adjust_future | refund`.
- `public.record_receipt(...)`, `public.reverse_receipt(...)`, `public.issue_credit_note(...)`.
- Outstanding = invoice total − receipts − TDS − `reduce_due` credit notes. Status is derived: unpaid, part paid, paid, overdue, credited.

- [ ] DB tests: part payment then full payment with TDS closes the invoice; overpayment refused; credit note above the invoiced amount refused; a reversed receipt reopens the invoice; `adjust_future` and `refund` only on a paid invoice; no row in `ledger_entries` changes. See them fail.
- [ ] Migration; test reports `COLLECTION_TESTS_PASSED`.
- [ ] Screens: record payment, credit note, outstanding by age (0–30, 31–60, 61–90, 90+), client statement for a date range. Add "invoice due" and "payment overdue" reminders.
- [ ] Browser check: bill, part-collect, close, then credit a placement that left. Commit.

### Task 5: Reports and exports

**Files:** migration `export_log`; `tests/db/export_log.sql`; `src/lib/csv.ts`; `tests/unit/csv.test.ts`; `src/app/(app)/reports/{page.tsx,[report]/route.ts}`.

**Interfaces:** `toCsv(header: string[], rows: unknown[][]): string`. Reports: placements (filter by status), guarantee expiry, follow-ups, replacements, revenue ledger, invoices and outstanding, recruiter performance, client retention. Every download inserts into `export_log(actor, report, params, at)`, readable by Super Admin only. No KYC fields in any report.

- [ ] Unit tests: commas, quotes, newlines, non-English names (UTF-8 BOM), formula-leading cells escaped. DB test: a user cannot log as someone else or delete a log row. See them fail.
- [ ] Implement; tests green.
- [ ] Reports page with date and client filters, filtered by role; add Accounts to the Reports menu entry for money reports.
- [ ] Browser check: download two reports, confirm both are logged. Commit.

### Task 6: Client logins, read-only

**Files:** migration `client_portal`; `tests/db/client_portal.sql`; `src/app/(app)/portal/placements/page.tsx`; `src/app/(app)/settings/users/**` (invite with a client picked).

**Interfaces:** `public.portal_placements()` returns, for the caller's own active client only: placement id, code, employee name, employee code, designation, department, branch, joining date, end date, status, last working date. Nothing else.

- [ ] Before writing code, list every existing policy and `public` function that `client_hr` can reach today and close anything beyond their own client row and branches.
- [ ] DB tests for Review Focus 3 and 4, plus a direct select on every public table as client_hr. See them fail where access is new.
- [ ] Migration; test reports `CLIENT_PORTAL_TESTS_PASSED`; all other files in `tests/db/` still pass; run security advisors.
- [ ] Invite flow and the placements screen. Browser check. Commit.

### Task 7: Client confirmations and replacement requests

**Files:** migration `client_responses`; `tests/db/client_responses.sql`; `src/app/(app)/portal/confirmations/**`; placement detail page.

**Interfaces:** `client_responses(id, placement_id, kind, event_date, remarks, by, at, handled_by, handled_at)` with kind `joined | still_working | left | completed | replacement_requested`, append-only for clients. `public.submit_client_response(...)`, `public.mark_client_response_handled(p_id uuid)`.

- [ ] DB tests: client can answer only for their own placements; an answer changes no placement status, case or ledger row; recruiter sees answers on own placements only; client cannot mark one handled. See them fail.
- [ ] Migration; test reports `CLIENT_RESPONSE_TESTS_PASSED`.
- [ ] Portal form; answers show on the placement page and as a reminder for HR until handled.
- [ ] Browser check end to end: client says "completed", HR confirms completion citing it. Commit.

## Done when

- Every file in `tests/db/` reports PASSED, `npm test` and `npm run build` pass.
- One month runs end to end on test data: joinings invoiced, payments and TDS recorded, one early exit credited, outstanding and revenue reports agree with each other.
- The design's real acceptance, "Accounts closes one real month in it", is JOY's to do after this.

## Before a real client gets a login

Not build tasks, but Task 6 and 7 stay unused until these are done: the app is hosted on HTTPS, public sign-ups are off, two-factor is back on for privileged roles, daily backups run and one restore has been tested.
