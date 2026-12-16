create table public.client_responses (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements (id),
  kind text not null check (kind in ('joined', 'still_working', 'left', 'completed', 'replacement_requested')),
  event_date date,
  remarks text check (length(remarks) <= 1000),
  by uuid not null references public.profiles (id),
  at timestamptz not null default now(),
  handled_by uuid references public.profiles (id),
  handled_at timestamptz
);
create index client_responses_placement_idx on public.client_responses (placement_id);
create index client_responses_by_idx on public.client_responses (by);
create index client_responses_handled_by_idx on public.client_responses (handled_by);
create unique index client_responses_one_open on public.client_responses (placement_id, kind) where handled_at is null;
create trigger audit after insert or update or delete on public.client_responses for each row execute function private.audit();

alter table public.client_responses enable row level security;
revoke all on public.client_responses from anon, authenticated;
grant select on public.client_responses to authenticated;
-- Staff who can see the placement can see the answer. Client users cannot see placements, so they get nothing here.
create policy client_responses_select on public.client_responses for select to authenticated
  using (exists (select 1 from public.placements p where p.id = client_responses.placement_id));

-- Records what the client said. It never changes a placement, a case or the ledger.
create function private.submit_client_response(p_placement uuid, p_kind text, p_on date, p_remarks text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if (select private.my_role()) is distinct from 'client_hr' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.placements where id = p_placement and client_id = (select private.my_client_id()) and status <> 'rejected') then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if p_kind is null or p_kind not in ('joined', 'still_working', 'left', 'completed', 'replacement_requested')
     or (p_kind in ('joined', 'left', 'completed') and p_on is null)
     or p_on > (now() at time zone 'Asia/Kolkata')::date
     or length(p_remarks) > 1000 then
    raise exception 'invalid answer' using errcode = '23514';
  end if;
  insert into public.client_responses (placement_id, kind, event_date, remarks, by)
  values (p_placement, p_kind, p_on, nullif(btrim(p_remarks), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'already sent' using errcode = '23505';
end
$$;

create function private.mark_client_response_handled(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select private.my_role()) is null or (select private.my_role()) not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.client_responses set handled_by = (select auth.uid()), handled_at = now() where id = p_id and handled_at is null;
  if not found then raise exception 'already decided'; end if;
end
$$;

create function private.portal_responses()
returns table (id uuid, placement_id uuid, kind text, event_date date, remarks text, at timestamptz, handled boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.placement_id, r.kind, r.event_date, r.remarks, r.at, r.handled_at is not null
  from public.client_responses r
  join public.placements p on p.id = r.placement_id
  where (select private.my_role()) = 'client_hr'
    and p.client_id = (select private.my_client_id())
  order by r.at desc
$$;

create function public.submit_client_response(p_placement uuid, p_kind text, p_on date, p_remarks text)
returns uuid language sql set search_path = '' as $$
  select private.submit_client_response(p_placement, p_kind, p_on, p_remarks)
$$;
create function public.mark_client_response_handled(p_id uuid)
returns void language sql set search_path = '' as $$
  select private.mark_client_response_handled(p_id)
$$;
create function public.portal_responses()
returns table (id uuid, placement_id uuid, kind text, event_date date, remarks text, at timestamptz, handled boolean)
language sql stable set search_path = '' as $$
  select * from private.portal_responses()
$$;

revoke execute on function
  private.submit_client_response(uuid, text, date, text), private.mark_client_response_handled(uuid), private.portal_responses(),
  public.submit_client_response(uuid, text, date, text), public.mark_client_response_handled(uuid), public.portal_responses()
  from public, anon;
grant execute on function
  private.submit_client_response(uuid, text, date, text), private.mark_client_response_handled(uuid), private.portal_responses(),
  public.submit_client_response(uuid, text, date, text), public.mark_client_response_handled(uuid), public.portal_responses()
  to authenticated;
