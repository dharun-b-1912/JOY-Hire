create sequence public.vacancy_code_seq;
grant usage on sequence public.vacancy_code_seq to authenticated;

create table public.vacancies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.next_code('VAC', 'public.vacancy_code_seq', 4),
  client_id uuid not null references public.clients (id),
  branch_id uuid,
  department text not null check (btrim(department) <> ''),
  designation text not null check (btrim(designation) <> ''),
  job_category text,
  qualification text,
  experience text,
  headcount int not null check (headcount > 0),
  salary_min numeric(12,2) check (salary_min >= 0),
  salary_max numeric(12,2) check (salary_max is null or salary_min is null or salary_max >= salary_min),
  annual_ctc numeric(12,2) check (annual_ctc >= 0),
  description text,
  joining_deadline date,
  recruiter_id uuid references public.profiles (id),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'on_hold', 'closed', 'cancelled')),
  created_at timestamptz not null default now(),
  foreign key (client_id, branch_id) references public.client_branches (client_id, id)
);
create index vacancies_client_idx on public.vacancies (client_id, branch_id);
create index vacancies_recruiter_idx on public.vacancies (recruiter_id);

create trigger audit after insert or update or delete on public.vacancies for each row execute function private.audit();
alter table public.vacancies enable row level security;
revoke all on public.vacancies from anon, authenticated;
grant select, insert, update on public.vacancies to authenticated;

create policy vacancies_select on public.vacancies for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts')
  or ((select private.my_role()) = 'recruiter' and recruiter_id = (select auth.uid())));
create policy vacancies_insert on public.vacancies for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));
create policy vacancies_update on public.vacancies for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager'))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));

-- HR Managers assign vacancies and Management filters by recruiter, so both may read recruiter names.
drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (select private.my_role()) = 'super_admin'
  or ((select private.my_role()) in ('hr_manager', 'management') and role = 'recruiter'));
