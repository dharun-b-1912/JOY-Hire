create function private.next_code(prefix text, seq regclass, width int) returns text
language sql volatile set search_path = '' as $$
  select prefix || '-' || case when length(n) >= width then n else lpad(n, width, '0') end
  from (select nextval(seq)::text as n) s
$$;
revoke execute on function private.next_code(text, regclass, int) from public;
grant execute on function private.next_code(text, regclass, int) to authenticated;

create sequence public.client_code_seq;
grant usage on sequence public.client_code_seq to authenticated;
alter table public.clients
  alter column code set default private.next_code('CLI', 'public.client_code_seq', 4),
  add column industry text,
  add column gstin text,
  add column registration_no text,
  add column registered_address text;

create table public.client_branches (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  name text not null check (btrim(name) <> ''),
  address text,
  is_active boolean not null default true,
  unique (client_id, id)
);

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  kind text not null check (kind in ('hr', 'accounts', 'escalation')),
  name text not null check (btrim(name) <> ''),
  phone text,
  email text
);
create index client_contacts_client_idx on public.client_contacts (client_id);

create table public.client_agreements (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  version int not null,
  effective_from date not null,
  effective_to date check (effective_to is null or effective_to >= effective_from),
  fee_percent numeric(6,3) not null default 8.33 check (fee_percent >= 0 and fee_percent <= 100),
  retention_days int not null default 90 check (retention_days > 0),
  replacement_policy text check (replacement_policy in ('A', 'B', 'C')),
  replacement_deadline_days int check (replacement_deadline_days > 0),
  credit_days int check (credit_days >= 0),
  gst_applicable boolean not null default true,
  created_at timestamptz not null default now(),
  unique (client_id, version)
);

create table public.agreement_overrides (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.client_agreements (id),
  scope text not null check (scope in ('department', 'branch', 'job_category')),
  match text not null check (btrim(match) <> ''),
  fee_percent numeric(6,3) check (fee_percent >= 0 and fee_percent <= 100),
  retention_days int check (retention_days > 0),
  replacement_policy text check (replacement_policy in ('A', 'B', 'C'))
);
create unique index agreement_overrides_key on public.agreement_overrides (agreement_id, scope, lower(btrim(match)));

create trigger audit after insert or update or delete on public.client_branches for each row execute function private.audit();
create trigger audit after insert or update or delete on public.client_contacts for each row execute function private.audit();
create trigger audit after insert or update or delete on public.client_agreements for each row execute function private.audit();
create trigger audit after insert or update or delete on public.agreement_overrides for each row execute function private.audit();

alter table public.client_branches enable row level security;
alter table public.client_contacts enable row level security;
alter table public.client_agreements enable row level security;
alter table public.agreement_overrides enable row level security;

revoke all on public.client_branches, public.client_contacts, public.client_agreements, public.agreement_overrides from anon, authenticated;
grant select, insert, update on public.client_branches, public.client_contacts to authenticated;
grant select, insert on public.client_agreements, public.agreement_overrides to authenticated;

create policy branches_select on public.client_branches for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  or ((select private.my_role()) = 'client_hr' and client_id = (select private.my_client_id())));
create policy branches_insert on public.client_branches for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));
create policy branches_update on public.client_branches for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager'))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));

create policy contacts_select on public.client_contacts for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts'));
create policy contacts_insert on public.client_contacts for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));
create policy contacts_update on public.client_contacts for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager'))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));

create policy agreements_select on public.client_agreements for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts'));
create policy agreements_insert on public.client_agreements for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));
create policy overrides_select on public.agreement_overrides for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts'));
create policy overrides_insert on public.agreement_overrides for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));

create function public.create_agreement(p_client uuid, p_terms jsonb, p_overrides jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare v int; a uuid;
begin
  select coalesce(max(version), 0) + 1 into v from public.client_agreements where client_id = p_client;
  insert into public.client_agreements (client_id, version, effective_from, effective_to, fee_percent, retention_days,
    replacement_policy, replacement_deadline_days, credit_days, gst_applicable)
  values (p_client, v, (p_terms->>'effective_from')::date, (p_terms->>'effective_to')::date,
    (p_terms->>'fee_percent')::numeric, (p_terms->>'retention_days')::int,
    p_terms->>'replacement_policy', (p_terms->>'replacement_deadline_days')::int,
    (p_terms->>'credit_days')::int, coalesce((p_terms->>'gst_applicable')::boolean, true))
  returning id into a;
  insert into public.agreement_overrides (agreement_id, scope, match, fee_percent, retention_days, replacement_policy)
  select a, o->>'scope', btrim(o->>'match'), (o->>'fee_percent')::numeric, (o->>'retention_days')::int, o->>'replacement_policy'
  from jsonb_array_elements(p_overrides) o;
  return v;
end
$$;

create function public.resolve_terms(p_client uuid, p_on date, p_department text, p_branch uuid, p_job_category text)
returns table (agreement_id uuid, version int, fee_percent numeric, retention_days int, replacement_policy text)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.version,
    coalesce(d.fee_percent, b.fee_percent, j.fee_percent, a.fee_percent),
    coalesce(d.retention_days, b.retention_days, j.retention_days, a.retention_days),
    coalesce(d.replacement_policy, b.replacement_policy, j.replacement_policy, a.replacement_policy)
  from public.client_agreements a
  left join public.agreement_overrides d on d.agreement_id = a.id and d.scope = 'department' and lower(btrim(d.match)) = lower(btrim(p_department))
  left join public.agreement_overrides b on b.agreement_id = a.id and b.scope = 'branch' and b.match = p_branch::text
  left join public.agreement_overrides j on j.agreement_id = a.id and j.scope = 'job_category' and lower(btrim(j.match)) = lower(btrim(p_job_category))
  where a.client_id = p_client and a.effective_from <= p_on and (a.effective_to is null or a.effective_to >= p_on)
  order by a.effective_from desc, a.version desc
  limit 1
$$;

revoke execute on function public.create_agreement(uuid, jsonb, jsonb), public.resolve_terms(uuid, date, text, uuid, text) from public, anon;
grant execute on function public.create_agreement(uuid, jsonb, jsonb), public.resolve_terms(uuid, date, text, uuid, text) to authenticated;
