# JOY Hire Phase 0: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running app where invited users sign in, privileged users pass MFA, each role sees only what it is allowed to, and every sensitive change is audited.

**Architecture:** One Next.js app talking to the existing Supabase project. Authorization lives in Postgres row-level security, driven by a `profiles` row per user. Access tests run real SQL as each role inside a transaction that is always rolled back (no Docker on this machine).

**Tech Stack:** Node 24, Next.js 16.5.2, React 19.3.1, TypeScript, Tailwind 4.3.5, shadcn 4.24.1, `@supabase/supabase-js` 2.120.1, `@supabase/ssr` 0.12.7, Vitest 5.1.2, `pg` 8.23.1, Supabase CLI 2.116.0.

**Spec:** `docs/superpowers/specs/2026-12-16-joy-hire-design.md`

## Global Constraints

- Supabase project ref `pfubogygtpfleigqnkqt`. It is both dev and future production until real data arrives at the end of Phase 2.
- Schema changes only through files created with `supabase migration new <name>` and applied with `supabase db push`.
- Every table in `public` has RLS enabled and explicit grants. No grants to `anon`.
- Authorization never reads `user_metadata`. `SECURITY DEFINER` helpers live in schema `private`, with `set search_path = ''`.
- Roles, exact values: `super_admin`, `management`, `hr_manager`, `recruiter`, `accounts`, `client_hr`.
- TOTP MFA (`aal2`) required for `super_admin`, `management`, `accounts`, enforced in RLS as well as in the UI.
- `SUPABASE_SECRET_KEY` and `DATABASE_URL` are server-only, in gitignored `.env.local`, never prefixed `NEXT_PUBLIC_`, never printed.
- Next.js 16: request interception is `src/proxy.ts` (not `middleware.ts`).
- Check current Supabase changelog/docs before writing auth code.
- UI: white, emerald, dark green; usable at 375px width; English only.
- Pin exact package versions (`npm i --save-exact`), commit the lockfile.

## Review Focus

1. A user deactivated while still signed in: next query returns nothing, without waiting for token expiry. (Task 2 test)
2. A user editing their own profile through the Data API to become `super_admin` or change `client_id`: denied. (Task 2 test)
3. A privileged user with password but no MFA code calling the Data API directly: sees no business data. (Task 2 test)
4. The last active Super Admin demoting or deactivating themselves: refused, or JOY is locked out. (Task 4 test)
5. An invite link used twice or after expiry: clear message, no session, no password change. (Task 3 test)

## Needed from the user before Task 2

- Put `DATABASE_URL` (Session pooler string from Supabase > Connect), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` into `.env.local`. The user types the secrets; they are not pasted into chat.
- Turn off public sign-ups in Supabase > Authentication > Sign In / Providers (before Task 3).

## File map

```
src/proxy.ts                        session refresh + signed-out / MFA redirects
src/lib/supabase/{server,client,admin}.ts   the three Supabase clients
src/lib/auth.ts                     current profile, role guards
src/lib/nav.ts                      menu items per role (pure data + filter)
src/app/(auth)/{login,invite,mfa}/  public and pre-MFA pages
src/app/(app)/layout.tsx            signed-in shell
src/app/(app)/settings/users/       user management
src/app/(app)/settings/audit/       audit log viewer
supabase/migrations/*_foundation.sql
tests/db/{helpers.ts,access.test.ts,users.test.ts}
tests/unit/{nav.test.ts,invite.test.ts}
scripts/bootstrap-admin.mjs         creates the first Super Admin
```

---

### Task 1: Project skeleton

**Files:** Create the Next.js app in the repo root (keep `.mcp.json`, `.claude/`, `docs/`), `vitest.config.ts`, `.env.example`, `.gitignore`.

**Interfaces:** Produces scripts `npm run dev`, `npm run build`, `npm test` (unit), `npm run test:db` (files in `tests/db`, serial, loads `.env.local`). Import alias `@/` = `src/`.

- [ ] **Step 1:** `git init`. Scaffold with `create-next-app@16.5.2` (TypeScript, Tailwind, App Router, `src/`, npm) in an empty temp directory and move it in, since the root is not empty.
- [ ] **Step 2:** Install the pinned packages from Tech Stack; run `shadcn init`; set theme primary to emerald-700, sidebar to emerald-950, background white.
- [ ] **Step 3:** `.env.example` lists the four variable names with empty values. `.gitignore` covers `.env*` except `.env.example`, plus `.claude/settings.local.json`.
- [ ] **Step 4:** Verify: `npm run build` exits 0, and `git status --short` shows no `.env.local`.
- [ ] **Step 5:** Commit `chore: scaffold JOY Hire` (includes `docs/`).

### Task 2: Schema, roles, RLS, audit log

**Files:** Create `supabase/migrations/<generated>_foundation.sql`, `tests/db/helpers.ts`, `tests/db/access.test.ts`.

**Interfaces:**
- Produces enum `public.app_role` (six values above).
- `public.clients(id uuid pk, code text unique not null, name text not null, is_active boolean not null default true, created_at timestamptz)`. Phase 1 adds the remaining columns.
- `public.profiles(id uuid pk references auth.users, full_name text not null, role app_role not null, client_id uuid references clients, is_active boolean not null default true)`, with check `(role = 'client_hr') = (client_id is not null)`.
- `public.audit_log(id bigint identity, at timestamptz, actor uuid, action text, table_name text, row_id text, old jsonb, new jsonb)`, written by trigger `private.audit()` on `clients` and `profiles`.
- `private.current_role() returns public.app_role`: the caller's role, or null when there is no profile, the profile is inactive, or the role requires MFA and `auth.jwt()->>'aal'` is not `aal2`. **All later policies build on this.**
- `private.current_client_id() returns uuid`.
- Test helper `asUser(who: {role: AppRole, aal?: 'aal1'|'aal2', clientId?: string, active?: boolean}, fn: (q: Query) => Promise<T>): Promise<T>`: opens a transaction, seeds the auth user and profile, does `set local role authenticated` and sets `request.jwt.claims`, runs `fn`, always rolls back.

Policies:

| Table | select | insert / update |
|---|---|---|
| `clients` | all staff roles; `client_hr` only `id = current_client_id()` | `super_admin`, `hr_manager` |
| `profiles` | own row (also at aal1, so the app can route to MFA); `super_admin` all | `super_admin` only |
| `audit_log` | `super_admin` | nobody; trigger only. No update or delete for any API role |

- [ ] **Step 1: Write the failing tests** in `access.test.ts`. Seed clients A and B in each transaction.

```ts
test('client_hr sees only its own client', () =>
  asUser({role:'client_hr', clientId: A}, async q =>
    expect(await ids(q, 'clients')).toEqual([A])))

test.each(['hr_manager','recruiter'])('%s sees all clients at aal1', ...)   // contains A and B
test.each(['super_admin','management','accounts'])('%s sees no clients at aal1', ...)  // []
test.each(['super_admin','management','accounts'])('%s sees all clients at aal2', ...) // A and B
test.each(['management','recruiter','accounts','client_hr'])('%s cannot insert a client', ...) // rejects /row-level security/
test('deactivated user sees nothing with a valid token', ...)               // active:false -> []
test('user cannot promote themselves', ...)     // update profiles set role='super_admin' -> 0 rows, role unchanged
test('client_hr cannot move themselves to another client', ...)  // 0 rows, client_id unchanged
test('client change is audited with actor', ...)   // hr_manager inserts; as owner, audit_log has 1 row, actor = user id
test('audit_log cannot be altered', ...)           // super_admin aal2: update and delete reject or affect 0 rows
test('anon reads nothing', ...)                    // set local role anon -> permission denied on all three tables
```

- [ ] **Step 2:** `npm run test:db`. Expected: FAIL, `relation "public.clients" does not exist`.
- [ ] **Step 3:** Load the `supabase-postgres-best-practices` skill, create the migration with `supabase migration new foundation`, implement the interfaces and policies above, apply with `supabase db push --db-url` using the env value.
- [ ] **Step 4:** `npm run test:db`. Expected: all PASS.
- [ ] **Step 5:** Run Supabase security advisors (MCP `get_advisors`). Expected: no findings on these objects.
- [ ] **Step 6:** Commit `feat: roles, RLS and audit log`.

### Task 3: Sign in, invite acceptance, MFA

**Files:** Create `src/proxy.ts`, `src/lib/supabase/{server,client,admin}.ts`, `src/lib/auth.ts`, `src/app/(auth)/{login,invite,mfa}/`, `scripts/bootstrap-admin.mjs`, `tests/unit/invite.test.ts`.

**Interfaces:**
- Consumes `profiles`, `app_role`.
- Produces `requireProfile(): Promise<Profile>` (redirects to `/login`, or `/mfa` when the role needs aal2) and `requireRole(...roles: AppRole[]): Promise<Profile>` (404 otherwise), in `src/lib/auth.ts`. `type Profile = {id: string; fullName: string; role: AppRole; clientId: string | null}`.
- Produces `acceptInvite(tokenHash: string, password: string): Promise<{ok: true} | {ok: false; message: string}>`.
- Server code verifies identity with `getClaims()`/`getUser()`, never `getSession()`.

- [ ] **Step 1: Write the failing tests** in `invite.test.ts`, with the Supabase auth client mocked: `verifyOtp` returning `otp_expired` gives `{ok:false, message:'This invite link has expired or was already used. Ask your admin for a new one.'}` and `updateUser` is not called; a password under 10 characters is rejected before `verifyOtp` is called.
- [ ] **Step 2:** `npm test`. Expected: FAIL, `acceptInvite` not found.
- [ ] **Step 3:** Implement. `/invite?token_hash=...` shows the form and calls `verifyOtp` only on submit, so link previews in email or WhatsApp do not use up the link. `/mfa` enrols TOTP (QR) on first visit and challenges afterwards. Post-login redirect is always `/dashboard`; no `next` parameter.
- [ ] **Step 4:** `bootstrap-admin.mjs <email> <full name>` creates a `super_admin` profile via the secret key and prints a one-time invite link. Refuses to run if an active Super Admin exists.
- [ ] **Step 5:** `npm test` passes. Then in the browser: bootstrap, open the link, set password, enrol MFA (user scans the QR), sign out, sign in again and land on `/dashboard` only after the code.
- [ ] **Step 6:** Commit `feat: invite-only auth with TOTP`.

### Task 4: User management and audit viewer

**Files:** Create `src/app/(app)/settings/users/`, `src/app/(app)/settings/audit/`, `tests/db/users.test.ts`, one new migration.

**Interfaces:**
- Consumes `requireRole('super_admin')`, `asUser`.
- Produces DB trigger `private.keep_one_super_admin()` raising `at least one active Super Admin is required`.
- Produces server actions `inviteUser({email, fullName, role, clientId}): Promise<{link: string}>`, `setUserRole(id, role, clientId)`, `setUserActive(id, active)`. Each re-checks `requireRole('super_admin')` before touching the admin client.

- [ ] **Step 1: Write the failing tests** in `users.test.ts` (within the rolled-back transaction, first deactivate any existing Super Admins): demoting the only active Super Admin rejects with `/at least one active Super Admin/`; deactivating them rejects the same; with two, demoting one succeeds; a `client_hr` profile without `client_id` rejects on the check constraint.
- [ ] **Step 2:** `npm run test:db`. Expected: the two last-admin tests FAIL.
- [ ] **Step 3:** Implement trigger and actions. Users page: list, invite (shows a copyable link, since no email provider exists until Phase 4), change role, deactivate. Audit page: newest first, 50 per page.
- [ ] **Step 4:** `npm run test:db` passes. In the browser: invite a recruiter, accept in a private window, confirm `/settings/users` is a 404 for them, deactivate them, confirm their next page load returns to `/login`.
- [ ] **Step 5:** Commit `feat: user management and audit log viewer`.

### Task 5: App shell and role-based navigation

**Files:** Create `src/lib/nav.ts`, `src/app/(app)/layout.tsx`, placeholder pages for each menu entry, `tests/unit/nav.test.ts`.

**Interfaces:**
- Consumes `requireProfile()`, `requireRole()`.
- Produces `navFor(role: AppRole): {section: string; items: {label: string; href: string}[]}[]`. Later phases replace placeholder pages and do not change this signature.

Menu, from design section 8:

| Section | Items | Roles |
|---|---|---|
| Operations | Dashboard | all staff |
| Operations | Clients, Vacancies, Placements | all staff |
| Operations | Candidates & KYC, Interviews | super_admin, management, hr_manager, recruiter |
| Retention | Retention tracker, Follow-ups, Left employees, Replacements | super_admin, management, hr_manager, recruiter |
| Finance | Revenue, Negative ledger, Invoices & collections | super_admin, management, accounts |
| Management | Recruiter performance, Reports | super_admin, management, hr_manager |
| Management | Notifications | all staff |
| Management | Settings | super_admin |
| Client portal | My placements, Pending confirmations | client_hr only |

- [ ] **Step 1: Write the failing tests** in `nav.test.ts`: one exact-match assertion of the flattened labels per role, all six roles, from the table.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `navFor`, the layout (sidebar at `md` and up; below that a bottom bar with the first four items plus "Menu" opening a sheet) and placeholder pages, each guarded with `requireRole` for the roles in the table.
- [ ] **Step 4:** `npm test && npm run test:db && npm run build` all pass. Check in the browser at 375px and 1280px: no horizontal scroll, every visible menu item opens.
- [ ] **Step 5:** Commit `feat: app shell with role-based navigation`.

---

## Phase 0 is done when

- `npm test`, `npm run test:db` and `npm run build` pass.
- The user has signed in as Super Admin with MFA, invited one recruiter, and seen that the recruiter gets a different, smaller app.
