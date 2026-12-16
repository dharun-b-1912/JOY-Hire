# JOY Hire Phase 1: Recruitment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** JOY staff can add a client with its terms, open a vacancy, register a candidate, verify their KYC and take them from Registered to Selected.

**Architecture:** Same as Phase 0: Next.js server components and server actions calling Supabase as the signed-in user. Every permission is an RLS policy or a Postgres function; screens only reflect them.

**Tech Stack:** Already installed in Phase 0. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-16-joy-hire-design.md` (field lists and statuses: the PDF spec, sections 02–04).

## Global Constraints

- Branch `phase-1-recruitment`, cut from `phase-0-foundation`.
- Migrations are applied with the Supabase MCP `apply_migration` and saved under `supabase/migrations/` with the version Supabase assigns. No database password or secret key on disk.
- DB tests are SQL files in `tests/db/`, run with MCP `execute_sql`. Each always ends by raising (`<NAME>_TESTS_PASSED` or `_FAILED`), so nothing is kept. Run each before its migration and see it fail.
- Unit tests: `npm test`. Every task also ends with `npm run build` exiting 0.
- Every new table: RLS on, `revoke all from anon, authenticated`, explicit grants, `private.audit()` trigger, indexes on foreign keys. No DELETE grants.
- Policies use `private.my_role()`. Helpers that need `security definer` live in `private` with `set search_path = ''`.
- Two-factor stays off.
- Business dates are calendar dates in Asia/Kolkata. Currency INR.
- UI works at 375px and 1280px, touch targets 44px, white/emerald, English only.
- Every new screen is clicked through in the browser before its task is complete, including its submit buttons.

## Who can do what in this phase

| | Super Admin | Management | HR Manager | Recruiter | Accounts | Client HR |
|---|---|---|---|---|---|---|
| Clients, branches | edit | read | edit | read | read | own company row |
| Fee %, retention days, agreements | edit | read | edit | **hidden** | read | hidden |
| Vacancies | edit | read | edit | read assigned | read | hidden |
| Candidates | edit | read | edit | read all, edit | hidden | hidden |
| KYC files | open, verify | open | open, verify | upload, open | hidden | hidden |
| Applications, interviews | edit | read | edit | own vacancies | hidden | hidden |

## Review Focus

1. The same person registered twice with their number typed differently (`+91 98765-43210`, `098765 43210`): the existing candidate is shown, no second record. (Task 4)
2. A KYC file fetched straight from Storage without going through the app: denied, so no view escapes the log. (Task 5)
3. A recruiter calling the Data API for a vacancy or application assigned to someone else: nothing returned, nothing changed. (Tasks 3, 6)
4. A client's fee % changed later: the earlier agreement version is unchanged and still readable. (Task 2)
5. Two people moving the same application at once from two stale screens: the second is told to refresh, history has no impossible jump. (Task 6)

---

### Task 1: Leftover fixes from Phase 0

**Files:** migration `phase0_fixes`; modify `tests/db/users.sql`, `supabase/functions/invite-user/{index.ts,decide.ts}`, `tests/unit/reinvite.test.ts`, `src/lib/{actions.ts,invite.ts}`, `src/app/(auth)/{invite/form.tsx,set-password/page.tsx,login/page.tsx}`, `src/app/(app)/settings/users/{actions.ts,forms.tsx}`; new edge function `reset-link`.

**Interfaces:**
- Produces `shouldRollbackUser(createdAt: string, now: Date): boolean` in `decide.ts`: true only if the auth user was created under 60 seconds ago.
- Produces edge function `reset-link`: Super Admin only, body `{userId}`, returns `{tokenHash}` of type `recovery`. Opened at `/invite?token_hash=…&type=recovery`.
- Changes `acceptInvite(tokenHash, password, type: 'invite' | 'recovery')`.

- [ ] **Step 1:** Failing tests. `users.sql`: an active `super_admin` whose `auth.users.email_confirmed_at` is null does not count, so demoting the only confirmed one raises `at least one active Super Admin`; `update profiles set id = gen_random_uuid()` as Super Admin raises `permission denied`. Unit: `shouldRollbackUser` is true at 10s and false at 1 day; `acceptInvite('t', pw, 'recovery')` calls `verifyOtp({type:'recovery', token_hash:'t'})`.
- [ ] **Step 2:** Run both, see them fail.
- [ ] **Step 3:** Migration: trigger counts only confirmed users; replace the table-wide UPDATE grant on `profiles` with `(full_name, role, client_id, is_active)`. Guard the invite rollback. Deploy `reset-link`. Add "Create password reset link" to each user row, a "Confirm password" field to both password forms, and "Forgot your password? Ask your admin for a reset link." to the login page.
- [ ] **Step 4:** Tests and build pass.
- [ ] **Step 5:** Commit `fix: phase 0 review leftovers and password reset`.

### Task 2: Clients, branches and terms

**Files:** migration `clients_and_terms`; `tests/db/clients.sql`; `src/app/(app)/clients/{page.tsx,new/page.tsx,[id]/page.tsx,actions.ts}`.

**Interfaces:**
- `clients` gains `industry, gstin, registration_no, registered_address text`; `code` defaults to `CLI-0001` from a sequence.
- `client_branches(id, client_id, name, address, is_active)`; `client_contacts(id, client_id, kind, name, phone, email)`, kind in `hr|accounts|escalation`.
- `client_agreements(id, client_id, version int, effective_from date, effective_to date, fee_percent numeric(6,3) default 8.33, retention_days int default 90, replacement_policy text check in ('A','B','C'), replacement_deadline_days int, credit_days int, gst_applicable boolean)`, unique `(client_id, version)`. No UPDATE grant: a change is a new version.
- `agreement_overrides(id, agreement_id, scope text check in ('department','branch','job_category'), match text, fee_percent, retention_days, replacement_policy)`, nullable values inherit.
- `public.resolve_terms(p_client uuid, p_on date, p_department text, p_branch uuid, p_job_category text) returns table(agreement_id uuid, version int, fee_percent numeric, retention_days int, replacement_policy text)`, `security invoker`. Phase 2 calls this at joining.

- [ ] **Step 1:** Failing `clients.sql`: v1 at 8.33/90 with department `HR` override 60 days resolves to `8.33, 60` for HR and `8.33, 90` for `Production`; department beats branch beats job category; adding v2 at 10% effective tomorrow leaves today's result and the v1 row unchanged (Review Focus 4); update of an agreement row is denied; recruiter reads 0 agreements; management cannot insert.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, then screens: searchable client list; client page with tabs Details, Branches, Contacts, Terms. Terms shows the current version, past versions, and "New terms" prefilled from current.
- [ ] **Step 4:** SQL test and build pass; create a client with terms in the browser.
- [ ] **Step 5:** Commit `feat: clients with versioned terms`.

### Task 3: Vacancies

**Files:** migration `vacancies`; `tests/db/vacancies.sql`; `src/app/(app)/vacancies/{page.tsx,new/page.tsx,[id]/page.tsx,actions.ts}`.

**Interfaces:**
- `vacancies(id, code VAC-0001, client_id, branch_id, department, designation, job_category, qualification, experience, headcount int check > 0, salary_min, salary_max, annual_ctc numeric(12,2), description, joining_deadline date, recruiter_id uuid references profiles, priority text check in ('low','normal','high','urgent'), status text check in ('open','on_hold','closed','cancelled'))`.
- `public.recruiter_options() returns table(id uuid, full_name text)`: active recruiters, callable by `super_admin` and `hr_manager` only.

- [ ] **Step 1:** Failing `vacancies.sql`: recruiter A sees their vacancy and not recruiter B's (Review Focus 3); recruiter cannot insert or reassign; hr_manager can; client_hr sees 0; a branch belonging to another client is rejected.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, then screens: list grouped by client, then department, with positions required per group; filters for status and recruiter; create and edit form.
- [ ] **Step 4:** SQL test and build pass; create a vacancy and assign a recruiter in the browser.
- [ ] **Step 5:** Commit `feat: department-wise vacancies`.

### Task 4: Candidates

**Files:** migration `candidates`; `tests/db/candidates.sql`; `src/lib/phone.ts`; `tests/unit/phone.test.ts`; `src/app/(app)/candidates/{page.tsx,new/page.tsx,[id]/page.tsx,actions.ts}`.

**Interfaces:**
- `candidates(id, code CAN-000001, full_name, mobile text unique not null, alt_mobile, email, dob date, gender, current_address, permanent_address, district, state, pincode, preferred_location, emergency_contact, qualification, specialization, institution, passing_year int, certifications, skills text[], languages text[], is_fresher boolean, experience_months int, previous_employer, previous_designation, current_salary, expected_salary, notice_days int, preferred_designation, source text check in ('direct','portal','referral','college','agent','social','walk_in'), recruiter_id uuid)`.
- `normalizeMobile(input: string): string | null` returns the 10-digit Indian number or null. The database has a matching check `mobile ~ '^[6-9][0-9]{9}$'`.

- [ ] **Step 1:** Failing tests. `phone.test.ts`: `'+91 98765-43210'`, `'098765 43210'`, `'9876543210'` all give `'9876543210'`; `'12345'` and `''` give null. `candidates.sql`: second insert with the same mobile raises unique violation (Review Focus 1); recruiter reads candidates registered by another recruiter; accounts and client_hr read 0; management cannot update.
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Migration, helper, screens: list with search by name, mobile or code; one registration form in four sections (Personal, Education, Employment, Source). A duplicate mobile shows "This number belongs to CAN-000123, <name>" with a link; a matching email shows a warning and still allows saving.
- [ ] **Step 4:** Tests and build pass; register a candidate in the browser on a 375px viewport.
- [ ] **Step 5:** Commit `feat: candidate master with duplicate detection`.

### Task 5: KYC documents

**Files:** migration `kyc`; `tests/db/kyc.sql`; `src/app/(app)/candidates/[id]/kyc/{section.tsx,actions.ts}`.

**Interfaces:**
- Private bucket `kyc`, 10 MB limit, `application/pdf`, `image/jpeg`, `image/png`; object path `<candidate_id>/<uuid>`.
- `candidates` gains `consent_at timestamptz, consent_purpose text`. Uploads are refused until consent is recorded.
- `kyc_documents(id, candidate_id, kind, path, id_last4 text check (id_last4 ~ '^[0-9A-Z]{4}$'), status text check in ('pending','submitted','under_verification','verified','rejected','resubmission_required'), verifier_id, verified_at, remarks)`.
- `kyc_views(id, document_id, path, viewer, at)`, readable by `super_admin`, no write grants.
- `public.open_kyc_document(p_document uuid) returns text`: checks the role, inserts a `kyc_views` row, returns the path.
- The `storage.objects` select policy allows a read only if the caller has a `kyc_views` row for that path from the last 60 seconds. The server action calls the function, then signs a 60-second URL.
- `public.verify_kyc_document(p_document uuid, p_status text, p_remarks text)`: `super_admin` and `hr_manager` only; sets verifier and time from the session.

- [ ] **Step 1:** Failing `kyc.sql`: selecting the storage object without calling `open_kyc_document` returns 0 rows and after calling it returns 1 (Review Focus 2); accounts calling `open_kyc_document` is denied; recruiter calling `verify_kyc_document` is denied; insert for a candidate without consent is denied; opening writes exactly one view row with the caller as viewer.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, then the Documents section on the candidate page: consent step, upload with document type, status badge, Open, and Verify / Reject / Ask to resubmit for those allowed.
- [ ] **Step 4:** SQL test and build pass; upload a sample PDF, open it and verify it in the browser.
- [ ] **Step 5:** Commit `feat: KYC documents with logged access`.

### Task 6: Pipeline and interviews

**Files:** migration `applications`; `tests/db/applications.sql`; `src/lib/stages.ts`; `src/app/(app)/vacancies/[id]/pipeline/{board.tsx,actions.ts}`; `src/app/(app)/interviews/page.tsx`.

**Interfaces:**
- Stages in order: `registered, screening_pending, shortlisted, interview_scheduled, interview_completed, selected, offer_released, joining_pending`. Outcomes: `rejected, not_interested, offer_declined, no_show`. `joined` is deliberately absent: Phase 2 adds it with placement approval.
- `applications(id, candidate_id, vacancy_id, stage, unique(candidate_id, vacancy_id))`; `application_events(id, application_id, from_stage, to_stage, remarks, actor, at)`; `interviews(id, application_id, at timestamptz, mode, interviewer, result, remarks)`.
- `public.move_application(p_id uuid, p_from text, p_to text, p_remarks text) returns void`: the only way `stage` changes. Raises `stale` if the current stage is not `p_from`. Allows one step forward, or any outcome from a non-outcome stage; remarks required for an outcome.

- [ ] **Step 1:** Failing `applications.sql`: registered to selected in five moves writes five events with the actor; registered straight to selected is rejected; a second call with an outdated `p_from` raises `stale` and adds no event (Review Focus 5); a recruiter cannot move or read an application on another recruiter's vacancy (Review Focus 3); a direct `update applications set stage` is denied; `rejected` without remarks is refused.
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Migration, then screens: on the vacancy page, "Add candidate" and a pipeline grouped by stage (columns on desktop, stacked on phone) with counts and a Move action; per-application history; Interviews page listing upcoming and past interviews with schedule and result forms. `stages.ts` holds labels only.
- [ ] **Step 4:** SQL test and build pass; move one application to Selected in the browser.
- [ ] **Step 5:** Commit `feat: recruitment pipeline and interviews`.

---

## Phase 1 is done when

- Every file in `tests/db/` reports PASSED, `npm test` and `npm run build` pass, and Supabase security advisors show no new findings.
- In the browser: create a client, add a vacancy, register a candidate, verify one document, and move the candidate from Registered to Selected. All test records are removed afterwards.
- An invited recruiter sees only their assigned vacancy and no fee percentages.

## Not in this phase

Placements and "Joined" (Phase 2), bulk Excel import of candidates, resume reading (Phase 5), DPDP deletion-request screen (Phase 4).
