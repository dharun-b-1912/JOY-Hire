create table public.candidate_holds (
  candidate_id uuid primary key references public.candidates (id),
  reason text not null check (btrim(reason) <> '' and length(reason) <= 500),
  by uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index candidate_holds_by_idx on public.candidate_holds (by);
create trigger audit after insert or update or delete on public.candidate_holds for each row execute function private.audit();
alter table public.candidate_holds enable row level security;
revoke all on public.candidate_holds from anon, authenticated;
grant select on public.candidate_holds to authenticated;
create policy candidate_holds_select on public.candidate_holds for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter'));

create function private.hold_candidate(p_candidate uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select private.my_role())::text, '') not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required' using errcode = '23514';
  end if;
  insert into public.candidate_holds (candidate_id, reason, by)
  values (p_candidate, btrim(p_reason), (select auth.uid()))
  on conflict (candidate_id) do nothing;
end
$$;

create function private.release_candidate(p_candidate uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select private.my_role())::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.candidate_holds where candidate_id = p_candidate;
end
$$;

-- Definer, because "is this person free?" must count every recruiter's placements and applications.
-- It returns no fee, and names a client only to leads or to the recruiter whose record it is.
create function private.talent_pool(p_vacancy uuid, p_held boolean)
returns table (id uuid, code text, full_name text, mobile text, qualification text, specialization text, skills text[], district text,
  preferred_designation text, previous_designation text, expected_salary numeric,
  pool_group text, stage text, since date, client text, hold_reason text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  role text := coalesce((select private.my_role())::text, '');
  me uuid := (select auth.uid());
begin
  if role not in ('super_admin', 'management', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_vacancy is not null and role = 'recruiter' and not exists (
    select 1 from public.vacancies v where v.id = p_vacancy and (v.recruiter_id = me
      or exists (select 1 from public.replacement_cases rc where rc.vacancy_id = v.id and rc.recruiter_id = me and rc.status in ('open', 'joined')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select c.id, c.code, c.full_name, c.mobile, c.qualification, c.specialization, c.skills, c.district,
    c.preferred_designation, c.previous_designation, c.expected_salary,
    case when p.id is not null then 'left'
         when a.id is null then 'never'
         when a.open then 'in_process'
         else 'not_selected' end,
    a.stage,
    coalesce(p.last_working_date, (a.created_at at time zone 'Asia/Kolkata')::date),
    case when p.id is not null then case when role <> 'recruiter' or p.recruiter_id = me then p.client end
         when role <> 'recruiter' or a.recruiter_id = me then a.client end,
    h.reason
  from public.candidates c
  left join public.candidate_holds h on h.candidate_id = c.id
  left join lateral (
    select pl.id, pl.last_working_date, pl.recruiter_id, cl.name as client
    from public.placements pl join public.clients cl on cl.id = pl.client_id
    where pl.candidate_id = c.id and pl.status in ('left_early', 'completed') and pl.last_working_date is not null
    order by pl.last_working_date desc limit 1) p on true
  left join lateral (
    select ap.id, ap.stage, ap.created_at, v.recruiter_id, cl.name as client,
      v.status in ('open', 'on_hold') and ap.stage in ('registered', 'screening_pending', 'shortlisted', 'interview_scheduled', 'interview_completed') as open
    from public.applications ap join public.vacancies v on v.id = ap.vacancy_id join public.clients cl on cl.id = v.client_id
    where ap.candidate_id = c.id
    order by 6 desc, ap.created_at desc limit 1) a on true
  where (h.candidate_id is not null) = p_held
    and (p_held or (
      not exists (select 1 from public.placements pl where pl.candidate_id = c.id
        and (pl.status in ('pending_approval', 'live') or (pl.status = 'completed' and pl.last_working_date is null)))
      and not exists (select 1 from public.applications ap join public.vacancies v on v.id = ap.vacancy_id
        where ap.candidate_id = c.id and v.status <> 'cancelled' and ap.stage in ('selected', 'offer_released', 'joining_pending')
          and not exists (select 1 from public.placements pl where pl.application_id = ap.id and pl.status in ('left_early', 'completed') and pl.last_working_date is not null))
      and (p_vacancy is null or not exists (select 1 from public.applications ap where ap.candidate_id = c.id and ap.vacancy_id = p_vacancy))))
  order by c.code;
end
$$;

create function public.hold_candidate(p_candidate uuid, p_reason text)
returns void language sql set search_path = '' as $$ select private.hold_candidate(p_candidate, p_reason) $$;
create function public.release_candidate(p_candidate uuid)
returns void language sql set search_path = '' as $$ select private.release_candidate(p_candidate) $$;
create function public.talent_pool(p_vacancy uuid default null, p_held boolean default false)
returns table (id uuid, code text, full_name text, mobile text, qualification text, specialization text, skills text[], district text,
  preferred_designation text, previous_designation text, expected_salary numeric,
  pool_group text, stage text, since date, client text, hold_reason text)
language sql stable set search_path = '' as $$ select * from private.talent_pool(p_vacancy, p_held) $$;

revoke execute on function
  private.hold_candidate(uuid, text), private.release_candidate(uuid), private.talent_pool(uuid, boolean),
  public.hold_candidate(uuid, text), public.release_candidate(uuid), public.talent_pool(uuid, boolean)
  from public, anon;
grant execute on function
  private.hold_candidate(uuid, text), private.release_candidate(uuid), private.talent_pool(uuid, boolean),
  public.hold_candidate(uuid, text), public.release_candidate(uuid), public.talent_pool(uuid, boolean)
  to authenticated;
