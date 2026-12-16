create sequence public.candidate_code_seq;
grant usage on sequence public.candidate_code_seq to authenticated;

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.next_code('CAN', 'public.candidate_code_seq', 6),
  full_name text not null check (btrim(full_name) <> ''),
  mobile text not null unique check (mobile ~ '^[6-9][0-9]{9}$'),
  alt_mobile text,
  email text,
  dob date,
  gender text,
  current_address text,
  permanent_address text,
  district text,
  state text,
  pincode text,
  preferred_location text,
  emergency_contact text,
  qualification text,
  specialization text,
  institution text,
  passing_year int check (passing_year between 1950 and 2100),
  certifications text,
  skills text[] not null default '{}',
  languages text[] not null default '{}',
  is_fresher boolean not null default true,
  experience_months int check (experience_months >= 0),
  previous_employer text,
  previous_designation text,
  current_salary numeric(12,2) check (current_salary >= 0),
  expected_salary numeric(12,2) check (expected_salary >= 0),
  notice_days int check (notice_days >= 0),
  preferred_designation text,
  source text check (source in ('direct', 'portal', 'referral', 'college', 'agent', 'social', 'walk_in')),
  recruiter_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index candidates_recruiter_idx on public.candidates (recruiter_id);
create index candidates_email_idx on public.candidates (lower(email));

create trigger audit after insert or update or delete on public.candidates for each row execute function private.audit();
alter table public.candidates enable row level security;
revoke all on public.candidates from anon, authenticated;
grant select, insert, update on public.candidates to authenticated;

create policy candidates_select on public.candidates for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter'));
create policy candidates_insert on public.candidates for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter'));
create policy candidates_update on public.candidates for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter'))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter'));
