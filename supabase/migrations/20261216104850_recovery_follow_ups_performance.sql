-- Fee recovery
alter table public.ledger_entries drop constraint ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check
  check (kind in ('fee', 'secured', 'reversal', 'correction', 'recovery'));
create unique index ledger_one_recovery on public.ledger_entries (placement_id) where kind = 'recovery';

create function private.approve_recovery(p_case uuid, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.replacement_cases;
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into c from public.replacement_cases where id = p_case for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'completed' then raise exception 'replacement not completed'; end if;
  if exists (select 1 from public.ledger_entries where placement_id = c.original_placement_id and kind = 'recovery') then
    raise exception 'already decided';
  end if;
  -- Exactly what was reversed, on the original placement.
  insert into public.ledger_entries (placement_id, kind, amount, reason, actor)
  select placement_id, 'recovery', -amount, nullif(btrim(p_remarks), ''), auth.uid()
  from public.ledger_entries where placement_id = c.original_placement_id and kind = 'reversal';
  if not found then raise exception 'nothing to recover'; end if;
end
$$;
create function public.approve_recovery(p_case uuid, p_remarks text) returns void
language sql security invoker set search_path = '' as $$ select private.approve_recovery(p_case, p_remarks) $$;
revoke execute on function private.approve_recovery(uuid, text), public.approve_recovery(uuid, text) from public, anon;
grant execute on function private.approve_recovery(uuid, text), public.approve_recovery(uuid, text) to authenticated;

-- The return type gains a column, so the function has to be recreated.
drop function public.revenue_summary(date, date, uuid);
create function public.revenue_summary(p_from date, p_to date, p_client uuid)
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
  where (p_from is null or p.joining_date >= p_from)
    and (p_to is null or p.joining_date <= p_to)
    and (p_client is null or p.client_id = p_client)
$$;
revoke execute on function public.revenue_summary(date, date, uuid) from public, anon;
grant execute on function public.revenue_summary(date, date, uuid) to authenticated;

-- Follow-up log: insert-only.
create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements (id),
  day int not null check (day > 0),
  channel text not null check (channel in ('call', 'whatsapp', 'visit')),
  outcome text not null check (outcome in ('working', 'no_answer', 'issue')),
  risk text not null check (risk in ('low', 'medium', 'high', 'critical')),
  remarks text,
  actor uuid not null default auth.uid() references public.profiles (id),
  at timestamptz not null default now()
);
create index follow_ups_placement_idx on public.follow_ups (placement_id);
create index follow_ups_actor_idx on public.follow_ups (actor);
create trigger audit after insert or update or delete on public.follow_ups for each row execute function private.audit();
alter table public.follow_ups enable row level security;
revoke all on public.follow_ups from anon, authenticated;
grant select on public.follow_ups to authenticated;
grant insert (placement_id, day, channel, outcome, risk, remarks) on public.follow_ups to authenticated;
create policy follow_ups_select on public.follow_ups for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager')
  or ((select private.my_role()) = 'recruiter' and exists (select 1 from public.placements p where p.id = placement_id)));
create policy follow_ups_insert on public.follow_ups for insert to authenticated with check (
  actor = (select auth.uid())
  and exists (
    select 1 from public.placements p
    where p.id = placement_id and p.status = 'live'
      and ((select private.my_role()) in ('super_admin', 'hr_manager')
        or ((select private.my_role()) = 'recruiter' and p.recruiter_id = (select auth.uid())))));

-- Recruiter performance: invoker, so money comes only from ledger rows the caller may read.
create function public.recruiter_performance(p_from date, p_to date)
returns table (recruiter_id uuid, name text, joinings int, live int, completed int, left_early int, retention_percent numeric, secured numeric, reversed numeric, net numeric)
language sql stable security invoker set search_path = '' as $$
  select p.recruiter_id, coalesce(pr.full_name, 'Unknown'),
    count(*)::int,
    count(*) filter (where p.status = 'live')::int,
    count(*) filter (where p.status = 'completed')::int,
    count(*) filter (where p.status = 'left_early')::int,
    round(100.0 * count(*) filter (where p.status = 'completed') / nullif(count(*) filter (where p.status in ('completed', 'left_early')), 0), 1),
    coalesce(sum(m.secured), 0), coalesce(sum(m.reversed), 0), coalesce(sum(m.net), 0)
  from public.placements p
  left join public.profiles pr on pr.id = p.recruiter_id
  left join lateral (
    select sum(l.amount) filter (where l.kind = 'secured') as secured,
           -sum(l.amount) filter (where l.kind = 'reversal') as reversed,
           sum(l.amount) filter (where l.kind <> 'secured') as net
    from public.ledger_entries l where l.placement_id = p.id
  ) m on true
  where (select private.my_role()) in ('super_admin', 'management', 'hr_manager')
    and p.attempt = 0 and p.recruiter_id is not null
    and p.status in ('live', 'completed', 'left_early')
    and (p_from is null or p.joining_date >= p_from)
    and (p_to is null or p.joining_date <= p_to)
  group by p.recruiter_id, pr.full_name
  order by 3 desc, 2
$$;
revoke execute on function public.recruiter_performance(date, date) from public, anon;
grant execute on function public.recruiter_performance(date, date) to authenticated;
