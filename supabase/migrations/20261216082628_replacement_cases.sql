create sequence public.replacement_code_seq;
revoke all on sequence public.replacement_code_seq from anon, authenticated;

create table public.replacement_cases (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.next_code('REP', 'public.replacement_code_seq', 6),
  original_placement_id uuid not null unique references public.placements (id),
  vacancy_id uuid not null references public.vacancies (id),
  client_id uuid not null references public.clients (id),
  recruiter_id uuid references public.profiles (id),
  policy text not null check (policy in ('A', 'B', 'C')),
  retention_days int not null check (retention_days > 0),
  deadline date not null,
  status text not null default 'open' check (status in ('open', 'joined', 'completed', 'not_filled')),
  closed_reason text,
  created_at timestamptz not null default now()
);
create index replacement_cases_vacancy_idx on public.replacement_cases (vacancy_id);
create index replacement_cases_client_idx on public.replacement_cases (client_id);
create index replacement_cases_recruiter_idx on public.replacement_cases (recruiter_id);
create trigger audit after insert or update or delete on public.replacement_cases for each row execute function private.audit();

alter table public.placements
  add column replacement_case_id uuid references public.replacement_cases (id),
  add column attempt int not null default 0 check (attempt >= 0);
create index placements_replacement_case_idx on public.placements (replacement_case_id);

alter table public.replacement_cases enable row level security;
revoke all on public.replacement_cases from anon, authenticated;
grant select on public.replacement_cases to authenticated;
create policy replacement_cases_select on public.replacement_cases for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts')
  or ((select private.my_role()) = 'recruiter' and recruiter_id = (select auth.uid())));

-- An assigned recruiter sees the whole chain and the vacancy it belongs to. The case policy references no other table, so this cannot recurse.
drop policy placements_select on public.placements;
create policy placements_select on public.placements for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts')
  or ((select private.my_role()) = 'recruiter' and (
    recruiter_id = (select auth.uid())
    or exists (select 1 from public.replacement_cases c
               where c.recruiter_id = (select auth.uid()) and (c.id = replacement_case_id or c.original_placement_id = placements.id)))));
drop policy vacancies_select on public.vacancies;
create policy vacancies_select on public.vacancies for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts')
  or ((select private.my_role()) = 'recruiter' and (
    recruiter_id = (select auth.uid())
    or exists (select 1 from public.replacement_cases c
               where c.vacancy_id = vacancies.id and c.recruiter_id = (select auth.uid()) and c.status in ('open', 'joined')))));

create function private.open_replacement_case(p_placement uuid, p_last_day date) returns void
language sql security invoker set search_path = '' as $$
  insert into public.replacement_cases (original_placement_id, vacancy_id, client_id, policy, retention_days, deadline)
  select p.id, p.vacancy_id, p.client_id, coalesce(p.replacement_policy, 'C'), p.retention_days,
         p_last_day + coalesce((select a.replacement_deadline_days
                                from public.placement_fees f join public.client_agreements a on a.id = f.agreement_id
                                where f.placement_id = p.id), 30)
  from public.placements p where p.id = p_placement
$$;
revoke execute on function private.open_replacement_case(uuid, date) from public, anon, authenticated;

select private.open_replacement_case(id, last_working_date) from public.placements where status = 'left_early';

create or replace function private.decide_exit(p_exit uuid, p_approve boolean, p_last_day_completed boolean, p_evidence uuid, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.placements; e public.placement_exits;
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- Always lock the placement before the exit, the same order submit_exit uses.
  select pl.* into p from public.placements pl
  where pl.id = (select placement_id from public.placement_exits where id = p_exit) for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into e from public.placement_exits where id = p_exit for update;
  if e.status <> 'pending' then raise exception 'already decided'; end if;
  if p_approve is null then raise exception 'invalid decision' using errcode = '23514'; end if;

  update public.placement_exits
  set status = case when p_approve then 'approved' else 'rejected' end,
      decided_by = auth.uid(), decided_at = now(), decision_remarks = nullif(btrim(p_remarks), '')
  where id = e.id;
  if not p_approve then
    if coalesce(btrim(p_remarks), '') = '' then
      raise exception 'remarks are required' using errcode = '23514';
    end if;
    return;
  end if;

  if p.status = 'completed' then
    null; -- the guarantee is already met: only the last working day changes
  elsif p.status <> 'live' then
    raise exception 'not live';
  elsif e.last_working_date > p.end_date then
    raise exception 'confirm completion first';
  elsif e.last_working_date = p.end_date and p_last_day_completed is null then
    raise exception 'last day answer required';
  elsif e.last_working_date = p.end_date and p_last_day_completed then
    perform private.secure_placement(p.id, p_evidence);
  elsif p.replacement_case_id is not null then
    -- A replacement left: the original reversal already stands, so no money moves. The seat is owed again.
    update public.placements set status = 'left_early' where id = p.id;
    update public.replacement_cases set status = 'open' where id = p.replacement_case_id;
  else
    update public.placements set status = 'left_early', replacement_required = true where id = p.id;
    insert into public.ledger_entries (placement_id, kind, amount, reverses_id, reason, actor)
    select p.id, 'reversal', -sum(amount), (array_agg(id) filter (where kind = 'fee'))[1], e.reason, auth.uid()
    from public.ledger_entries where placement_id = p.id and kind in ('fee', 'correction');
    perform private.open_replacement_case(p.id, e.last_working_date);
  end if;
  update public.placements set last_working_date = e.last_working_date where id = p.id;
end
$$;

create function private.assign_replacement(p_case uuid, p_recruiter uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_recruiter and role = 'recruiter' and is_active) then
    raise exception 'not a recruiter' using errcode = '23514';
  end if;
  update public.replacement_cases set recruiter_id = p_recruiter where id = p_case and status in ('open', 'joined');
  if not found then raise exception 'case not open'; end if;
end
$$;

create function private.close_replacement(p_case uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'remarks are required' using errcode = '23514';
  end if;
  update public.replacement_cases set status = 'not_filled', closed_reason = btrim(p_reason) where id = p_case and status = 'open';
  if not found then raise exception 'case not open'; end if;
end
$$;

create function public.assign_replacement(p_case uuid, p_recruiter uuid) returns void
language sql security invoker set search_path = '' as $$ select private.assign_replacement(p_case, p_recruiter) $$;
create function public.close_replacement(p_case uuid, p_reason text) returns void
language sql security invoker set search_path = '' as $$ select private.close_replacement(p_case, p_reason) $$;
revoke execute on function private.assign_replacement(uuid, uuid), public.assign_replacement(uuid, uuid),
  private.close_replacement(uuid, text), public.close_replacement(uuid, text) from public, anon;
grant execute on function private.assign_replacement(uuid, uuid), public.assign_replacement(uuid, uuid),
  private.close_replacement(uuid, text), public.close_replacement(uuid, text) to authenticated;
