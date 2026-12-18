create table public.app_defaults (
  id text primary key default 'defaults' check (id = 'defaults'),
  fee_percent numeric(6,3) not null default 8.33 check (fee_percent >= 0 and fee_percent <= 100),
  retention_days int not null default 90 check (retention_days between 1 and 3650),
  follow_up_days int[] not null default '{1,3,7,15,30,45,60,75,85,90}'
    check (cardinality(follow_up_days) between 1 and 30 and 0 < all (follow_up_days))
);
insert into public.app_defaults default values;
create trigger audit after insert or update or delete on public.app_defaults for each row execute function private.audit();
alter table public.app_defaults enable row level security;
revoke all on public.app_defaults from anon, authenticated;
grant select on public.app_defaults to authenticated;
grant update (fee_percent, retention_days, follow_up_days) on public.app_defaults to authenticated;
create policy app_defaults_select on public.app_defaults for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts'));
create policy app_defaults_update on public.app_defaults for update to authenticated
  using ((select private.my_role()) = 'super_admin')
  with check ((select private.my_role()) = 'super_admin');

-- Who did what on one India-time day. Only names and statuses leave the audit log: never the old or new rows,
-- and no money tables.
create function private.activity(p_day date)
returns table (at timestamptz, who text, table_name text, action text, was text, status text, label text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.my_role() not in ('super_admin', 'management', 'hr_manager'), true) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select l.at, coalesce(p.full_name, 'Unknown'), l.table_name, l.action,
    coalesce(l.old->>'stage', l.old->>'status', l.old->>'outcome', l.old->>'result'),
    coalesce(l.new->>'stage', l.new->>'status', l.new->>'outcome', l.new->>'result'),
    coalesce(r->>'full_name', r->>'employee_name', r->>'designation', r->>'name', r->>'code',
      (select c.full_name from public.candidates c where c.id = (r->>'candidate_id')::uuid),
      (select x.employee_name from public.placements x where x.id = (r->>'placement_id')::uuid),
      (select c.full_name from public.applications a join public.candidates c on c.id = a.candidate_id where a.id = (r->>'application_id')::uuid),
      (select d.full_name from public.call_leads d where d.id = (r->>'lead_id')::uuid))
  from public.audit_log l
  cross join lateral (select coalesce(l.new, l.old) as r) j
  left join public.profiles p on p.id = l.actor
  where l.at >= (p_day::timestamp at time zone 'Asia/Kolkata')
    and l.at < ((p_day + 1)::timestamp at time zone 'Asia/Kolkata')
    and l.actor is not null
    and l.table_name in ('clients', 'vacancies', 'candidates', 'applications', 'interviews', 'placements', 'placement_exits',
      'follow_ups', 'replacement_cases', 'kyc_documents', 'call_leads', 'calls', 'client_responses')
    -- A call draft is not yet something that happened.
    and (l.table_name <> 'calls' or l.new->>'submitted_at' is not null)
  order by l.id desc
  limit 500;
end
$$;
create function public.activity(p_day date)
returns table (at timestamptz, who text, table_name text, action text, was text, status text, label text)
language sql stable security invoker set search_path = '' as $$ select * from private.activity(p_day) $$;
revoke execute on function private.activity(date), public.activity(date) from public, anon;
grant execute on function private.activity(date), public.activity(date) to authenticated;
