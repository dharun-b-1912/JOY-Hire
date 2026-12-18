-- Everything here only adds: the app version already running keeps working.

-- Follow-ups: what the problem is, and when to call next.
alter table public.follow_ups
  add column issues text[] not null default '{}'
    check (issues <@ array['salary', 'accommodation', 'transport', 'workplace', 'resignation', 'satisfaction']::text[]),
  add column next_date date;
grant insert (issues, next_date) on public.follow_ups to authenticated;

-- More document types.
alter table public.kyc_documents drop constraint kyc_documents_kind_check;
alter table public.kyc_documents add constraint kyc_documents_kind_check check (kind in
  ('aadhaar', 'pan', 'address', 'photo', 'resume', 'education', 'experience', 'relieving_letter', 'salary_slip', 'offer_letter', 'bank', 'other'));

-- Recruiter incentive, as a share of secured fees. 0 shows nothing.
alter table public.app_defaults add column incentive_percent numeric(6,3) not null default 0 check (incentive_percent between 0 and 100);
grant update (incentive_percent) on public.app_defaults to authenticated;

-- Running costs, for profitability.
create table public.costs (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null,
  category text not null check (btrim(category) <> '' and length(category) <= 100),
  amount numeric(12,2) not null check (amount > 0),
  note text check (length(note) <= 500),
  actor uuid not null default auth.uid() references public.profiles (id),
  at timestamptz not null default now()
);
create index costs_actor_idx on public.costs (actor);
create trigger audit after insert or update or delete on public.costs for each row execute function private.audit();
alter table public.costs enable row level security;
revoke all on public.costs from anon, authenticated;
grant select, delete on public.costs to authenticated;
grant insert (spent_on, category, amount, note) on public.costs to authenticated;
create policy costs_select on public.costs for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'accounts'));
create policy costs_insert on public.costs for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'accounts') and actor = (select auth.uid()));
create policy costs_delete on public.costs for delete to authenticated using (
  (select private.my_role()) in ('super_admin', 'accounts'));

-- A client's logo and signed agreements.
create table public.client_files (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  kind text not null check (kind in ('logo', 'agreement')),
  path text not null unique,
  name text not null check (length(name) between 1 and 200),
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png')),
  uploaded_by uuid not null default auth.uid() references public.profiles (id),
  at timestamptz not null default now()
);
create index client_files_client_idx on public.client_files (client_id);
create index client_files_uploaded_by_idx on public.client_files (uploaded_by);
create trigger audit after insert or update or delete on public.client_files for each row execute function private.audit();
alter table public.client_files enable row level security;
revoke all on public.client_files from anon, authenticated;
grant select on public.client_files to authenticated;
grant insert (client_id, kind, path, name, content_type) on public.client_files to authenticated;
-- Agreements carry fee terms, so recruiters see the logo only.
create policy client_files_select on public.client_files for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts')
  or ((select private.my_role()) = 'recruiter' and kind = 'logo'));
create policy client_files_insert on public.client_files for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager') and uploaded_by = (select auth.uid())
  and split_part(path, '/', 1) = client_id::text);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-files', 'client-files', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);
create policy client_files_read on storage.objects for select to authenticated using (
  bucket_id = 'client-files' and exists (select 1 from public.client_files f where f.path = objects.name));
create policy client_files_add on storage.objects for insert to authenticated with check (
  bucket_id = 'client-files' and (select private.my_role()) in ('super_admin', 'hr_manager'));

-- Dashboard filters. The new arguments have defaults, so three-argument calls still work.
drop function public.dashboard_summary(date, date, uuid);
create function public.dashboard_summary(p_from date, p_to date, p_client uuid,
  p_branch uuid default null, p_department text default null, p_designation text default null, p_recruiter uuid default null, p_status text default null)
returns table (pending int, live int, completed int, left_early int, open_vacancies int, open_replacements int, overdue_replacements int)
language sql stable security invoker set search_path = '' as $$
  select p.*, v.n, r.open, r.overdue
  from (
    select count(*) filter (where pl.status = 'pending_approval')::int,
      count(*) filter (where pl.status = 'live')::int,
      count(*) filter (where pl.status = 'completed')::int,
      count(*) filter (where pl.status = 'left_early')::int
    from public.placements pl left join public.vacancies va on va.id = pl.vacancy_id
    where (p_from is null or pl.joining_date >= p_from)
      and (p_to is null or pl.joining_date <= p_to)
      and (p_client is null or pl.client_id = p_client)
      and (p_branch is null or va.branch_id = p_branch)
      and (p_department is null or va.department = p_department)
      and (p_designation is null or va.designation = p_designation)
      and (p_recruiter is null or pl.recruiter_id = p_recruiter)
      and (p_status is null or pl.status = p_status)
  ) p,
  (select count(*)::int as n from public.vacancies va where va.status = 'open'
    and (p_client is null or va.client_id = p_client) and (p_branch is null or va.branch_id = p_branch)
    and (p_department is null or va.department = p_department) and (p_designation is null or va.designation = p_designation)
    and (p_recruiter is null or va.recruiter_id = p_recruiter)) v,
  (select count(*)::int as open,
     count(*) filter (where c.deadline < (now() at time zone 'Asia/Kolkata')::date)::int as overdue
   from public.replacement_cases c left join public.vacancies va on va.id = c.vacancy_id
   where c.status = 'open' and (p_client is null or c.client_id = p_client) and (p_branch is null or va.branch_id = p_branch)
    and (p_department is null or va.department = p_department) and (p_designation is null or va.designation = p_designation)
    and (p_recruiter is null or c.recruiter_id = p_recruiter)) r
$$;
revoke execute on function public.dashboard_summary(date, date, uuid, uuid, text, text, uuid, text) from public, anon;
grant execute on function public.dashboard_summary(date, date, uuid, uuid, text, text, uuid, text) to authenticated;

drop function public.revenue_summary(date, date, uuid);
create function public.revenue_summary(p_from date, p_to date, p_client uuid,
  p_branch uuid default null, p_department text default null, p_designation text default null, p_recruiter uuid default null, p_status text default null)
returns table (gross numeric, under_guarantee numeric, secured numeric, reversed numeric, recovered numeric, net numeric)
language sql stable security invoker set search_path = '' as $$
  select
    coalesce(sum(l.amount) filter (where l.kind in ('fee', 'correction')), 0),
    coalesce(sum(l.amount) filter (where l.kind in ('fee', 'correction') and p.status = 'live'), 0),
    coalesce(sum(l.amount) filter (where l.kind = 'secured'), 0),
    coalesce(-sum(l.amount) filter (where l.kind = 'reversal'), 0),
    coalesce(sum(l.amount) filter (where l.kind = 'recovery'), 0),
    coalesce(sum(l.amount) filter (where l.kind <> 'secured'), 0)
  from public.ledger_entries l
  join public.placements p on p.id = l.placement_id
  left join public.vacancies va on va.id = p.vacancy_id
  where (p_from is null or p.joining_date >= p_from)
    and (p_to is null or p.joining_date <= p_to)
    and (p_client is null or p.client_id = p_client)
    and (p_branch is null or va.branch_id = p_branch)
    and (p_department is null or va.department = p_department)
    and (p_designation is null or va.designation = p_designation)
    and (p_recruiter is null or p.recruiter_id = p_recruiter)
    and (p_status is null or p.status = p_status)
$$;
revoke execute on function public.revenue_summary(date, date, uuid, uuid, text, text, uuid, text) from public, anon;
grant execute on function public.revenue_summary(date, date, uuid, uuid, text, text, uuid, text) to authenticated;

-- The work behind each recruiter's results. Candidates and interviews follow the candidate's recruiter.
create function public.recruiter_activity(p_from date, p_to date)
returns table (recruiter_id uuid, name text, registered int, interviews int, selections int, replacements_open int, replacements_joined int, replacement_days numeric)
language sql stable security invoker set search_path = '' as $$
  with registered as (
    select recruiter_id as id, count(*)::int as n from public.candidates
    where (p_from is null or (created_at at time zone 'Asia/Kolkata')::date >= p_from)
      and (p_to is null or (created_at at time zone 'Asia/Kolkata')::date <= p_to)
    group by 1
  ), interviewed as (
    select c.recruiter_id as id, count(*)::int as n from public.interviews i
    join public.applications a on a.id = i.application_id join public.candidates c on c.id = a.candidate_id
    where (p_from is null or (i.at at time zone 'Asia/Kolkata')::date >= p_from)
      and (p_to is null or (i.at at time zone 'Asia/Kolkata')::date <= p_to)
    group by 1
  ), selected as (
    select c.recruiter_id as id, count(distinct e.application_id)::int as n from public.application_events e
    join public.applications a on a.id = e.application_id join public.candidates c on c.id = a.candidate_id
    where e.to_stage = 'selected'
      and (p_from is null or (e.at at time zone 'Asia/Kolkata')::date >= p_from)
      and (p_to is null or (e.at at time zone 'Asia/Kolkata')::date <= p_to)
    group by 1
  ), owed as (
    select recruiter_id as id, count(*)::int as n from public.replacement_cases where status = 'open' group by 1
  ), replaced as (
    select p.recruiter_id as id, count(*)::int as n,
      round(avg(p.joining_date - (rc.created_at at time zone 'Asia/Kolkata')::date), 1) as days
    from public.placements p join public.replacement_cases rc on rc.id = p.replacement_case_id
    where p.status in ('live', 'completed', 'left_early')
      and (p_from is null or p.joining_date >= p_from) and (p_to is null or p.joining_date <= p_to)
    group by 1
  )
  select pr.id, pr.full_name, coalesce(r.n, 0), coalesce(i.n, 0), coalesce(s.n, 0), coalesce(o.n, 0), coalesce(x.n, 0), x.days
  from public.profiles pr
  left join registered r on r.id = pr.id left join interviewed i on i.id = pr.id left join selected s on s.id = pr.id
  left join owed o on o.id = pr.id left join replaced x on x.id = pr.id
  where (select private.my_role()) in ('super_admin', 'management', 'hr_manager')
    and (pr.role = 'recruiter' or r.n > 0 or i.n > 0 or s.n > 0 or o.n > 0 or x.n > 0)
  order by 2
$$;
revoke execute on function public.recruiter_activity(date, date) from public, anon;
grant execute on function public.recruiter_activity(date, date) to authenticated;
