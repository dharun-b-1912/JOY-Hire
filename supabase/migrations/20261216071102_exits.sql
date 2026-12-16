alter table public.placements add column replacement_required boolean not null default false;

create table public.placement_exits (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements (id),
  last_working_date date not null,
  reason text not null check (btrim(reason) <> ''),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_by uuid not null references public.profiles (id),
  submitted_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_remarks text
);
create index placement_exits_placement_idx on public.placement_exits (placement_id);
create unique index placement_exits_one_open on public.placement_exits (placement_id) where status <> 'rejected';
create index placement_exits_submitted_by_idx on public.placement_exits (submitted_by);
create index placement_exits_decided_by_idx on public.placement_exits (decided_by);
create trigger audit after insert or update or delete on public.placement_exits for each row execute function private.audit();

alter table public.placement_exits enable row level security;
revoke all on public.placement_exits from anon, authenticated;
grant select on public.placement_exits to authenticated;
-- Visible to whoever can see the placement.
create policy placement_exits_select on public.placement_exits for select to authenticated using (
  exists (select 1 from public.placements p where p.id = placement_id));

create function private.submit_exit(p_placement uuid, p_last_day date, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  p public.placements; new_id uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.placements where id = p_placement for update;
  if not found or (role = 'recruiter' and p.recruiter_id is distinct from auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p.status not in ('live', 'completed') then raise exception 'not live'; end if;
  if p_last_day is null or p_last_day < p.joining_date or p_last_day > (now() at time zone 'Asia/Kolkata')::date
     or coalesce(btrim(p_reason), '') = '' then
    raise exception 'invalid exit details' using errcode = '23514';
  end if;
  if p.status = 'live' and p_last_day > p.end_date then raise exception 'confirm completion first'; end if;
  insert into public.placement_exits (placement_id, last_working_date, reason, submitted_by)
  values (p.id, p_last_day, btrim(p_reason), auth.uid())
  returning id into new_id;
  return new_id;
end
$$;

create function private.decide_exit(p_exit uuid, p_approve boolean, p_last_day_completed boolean, p_evidence uuid, p_remarks text) returns void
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
  else
    update public.placements set status = 'left_early', replacement_required = true where id = p.id;
    insert into public.ledger_entries (placement_id, kind, amount, reverses_id, reason, actor)
    select p.id, 'reversal', -sum(amount), (array_agg(id) filter (where kind = 'fee'))[1], e.reason, auth.uid()
    from public.ledger_entries where placement_id = p.id and kind in ('fee', 'correction');
  end if;
  update public.placements set last_working_date = e.last_working_date where id = p.id;
end
$$;

create or replace function private.confirm_completion(p_placement uuid, p_evidence uuid, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.placements;
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.placements where id = p_placement for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p.status <> 'live' then raise exception 'not live'; end if;
  if (now() at time zone 'Asia/Kolkata')::date <= p.end_date then raise exception 'period not over'; end if;
  if exists (select 1 from public.placement_exits where placement_id = p.id and status = 'pending') then
    raise exception 'exit pending';
  end if;
  perform private.secure_placement(p.id, p_evidence);
  if nullif(btrim(p_remarks), '') is not null then
    update public.placements set decision_remarks = btrim(p_remarks) where id = p.id;
  end if;
end
$$;

create function public.submit_exit(p_placement uuid, p_last_day date, p_reason text) returns uuid
language sql security invoker set search_path = '' as $$ select private.submit_exit(p_placement, p_last_day, p_reason) $$;
create function public.decide_exit(p_exit uuid, p_approve boolean, p_last_day_completed boolean, p_evidence uuid, p_remarks text) returns void
language sql security invoker set search_path = '' as $$ select private.decide_exit(p_exit, p_approve, p_last_day_completed, p_evidence, p_remarks) $$;

revoke execute on function private.submit_exit(uuid, date, text), public.submit_exit(uuid, date, text),
  private.decide_exit(uuid, boolean, boolean, uuid, text), public.decide_exit(uuid, boolean, boolean, uuid, text) from public, anon;
grant execute on function private.submit_exit(uuid, date, text), public.submit_exit(uuid, date, text),
  private.decide_exit(uuid, boolean, boolean, uuid, text), public.decide_exit(uuid, boolean, boolean, uuid, text) to authenticated;
