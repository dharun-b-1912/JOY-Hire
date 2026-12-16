create table public.applications (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (id),
  vacancy_id uuid not null references public.vacancies (id),
  stage text not null default 'registered' check (stage in ('registered', 'screening_pending', 'shortlisted', 'interview_scheduled', 'interview_completed', 'selected', 'offer_released', 'joining_pending', 'rejected', 'not_interested', 'offer_declined', 'no_show')),
  created_at timestamptz not null default now(),
  unique (candidate_id, vacancy_id)
);
create index applications_vacancy_idx on public.applications (vacancy_id);

create table public.application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.applications (id),
  from_stage text not null,
  to_stage text not null,
  remarks text,
  actor uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index application_events_application_idx on public.application_events (application_id);
create index application_events_actor_idx on public.application_events (actor);

create table public.interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id),
  at timestamptz not null,
  mode text not null check (mode in ('in_person', 'phone', 'video')),
  interviewer text,
  result text check (result in ('selected', 'rejected', 'on_hold', 'no_show')),
  remarks text
);
create index interviews_application_idx on public.interviews (application_id);

create trigger audit after insert or update or delete on public.applications for each row execute function private.audit();
create trigger audit after insert or update or delete on public.application_events for each row execute function private.audit();
create trigger audit after insert or update or delete on public.interviews for each row execute function private.audit();

alter table public.applications enable row level security;
alter table public.application_events enable row level security;
alter table public.interviews enable row level security;
revoke all on public.applications, public.application_events, public.interviews from anon, authenticated;
grant select on public.applications, public.application_events, public.interviews to authenticated;
grant insert (candidate_id, vacancy_id) on public.applications to authenticated;
grant insert (application_id, at, mode, interviewer), update (at, mode, interviewer, result, remarks) on public.interviews to authenticated;

-- A recruiter's reach is whatever the vacancies policy lets them see: their own.
create policy applications_select on public.applications for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter')
  and exists (select 1 from public.vacancies v where v.id = vacancy_id));
create policy applications_insert on public.applications for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter')
  and exists (select 1 from public.vacancies v where v.id = vacancy_id and v.status = 'open'));
create policy application_events_select on public.application_events for select to authenticated using (
  exists (select 1 from public.applications a where a.id = application_id));
create policy interviews_select on public.interviews for select to authenticated using (
  exists (select 1 from public.applications a where a.id = application_id));
create policy interviews_insert on public.interviews for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter')
  and exists (select 1 from public.applications a where a.id = application_id));
create policy interviews_update on public.interviews for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter')
    and exists (select 1 from public.applications a where a.id = application_id))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager', 'recruiter')
    and exists (select 1 from public.applications a where a.id = application_id));

create function private.move_application(p_id uuid, p_from text, p_to text, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  steps constant text[] := array['registered', 'screening_pending', 'shortlisted', 'interview_scheduled', 'interview_completed', 'selected', 'offer_released', 'joining_pending'];
  outcomes constant text[] := array['rejected', 'not_interested', 'offer_declined', 'no_show'];
  current_stage text; owner uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select a.stage, v.recruiter_id into current_stage, owner
  from public.applications a join public.vacancies v on v.id = a.vacancy_id
  where a.id = p_id for update of a;
  if not found or (role = 'recruiter' and owner is distinct from auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if current_stage is distinct from p_from then
    raise exception 'stale';
  end if;
  if current_stage = any (outcomes) then
    raise exception 'this application is closed' using errcode = '23514';
  end if;
  if p_to = any (outcomes) then
    if coalesce(btrim(p_remarks), '') = '' then
      raise exception 'remarks are required' using errcode = '23514';
    end if;
  elsif array_position(steps, p_to) is distinct from array_position(steps, p_from) + 1 then
    raise exception 'that move is not allowed' using errcode = '23514';
  end if;
  update public.applications set stage = p_to where id = p_id;
  insert into public.application_events (application_id, from_stage, to_stage, remarks, actor)
  values (p_id, p_from, p_to, nullif(btrim(p_remarks), ''), auth.uid());
end
$$;

create function public.move_application(p_id uuid, p_from text, p_to text, p_remarks text) returns void
language sql security invoker set search_path = '' as $$ select private.move_application(p_id, p_from, p_to, p_remarks) $$;

revoke execute on function private.move_application(uuid, text, text, text), public.move_application(uuid, text, text, text) from public, anon;
grant execute on function private.move_application(uuid, text, text, text), public.move_application(uuid, text, text, text) to authenticated;
