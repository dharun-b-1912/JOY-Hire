create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.app_role as enum ('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts', 'client_hr');

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id),
  full_name text not null,
  role public.app_role not null,
  client_id uuid references public.clients (id),
  is_active boolean not null default true,
  constraint client_hr_has_client check ((role = 'client_hr') = (client_id is not null))
);
create index profiles_client_id_idx on public.profiles (client_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  table_name text not null,
  row_id text not null,
  old jsonb,
  new jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);

-- Null unless the caller has an active profile and, for privileged roles, has passed MFA.
create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.is_active
    and (p.role not in ('super_admin', 'management', 'accounts')
         or (select auth.jwt() ->> 'aal') = 'aal2')
$$;

create function private.my_client_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.client_id
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
$$;

create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, action, table_name, row_id, old, new)
  values (
    (select auth.uid()), tg_op, tg_table_name,
    coalesce(to_jsonb(new), to_jsonb(old)) ->> 'id',
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.my_role(), private.my_client_id() to authenticated;

create trigger audit after insert or update or delete on public.clients
  for each row execute function private.audit();
create trigger audit after insert or update or delete on public.profiles
  for each row execute function private.audit();

alter table public.clients enable row level security;
alter table public.profiles enable row level security;
alter table public.audit_log enable row level security;

revoke all on public.clients, public.profiles, public.audit_log from anon, authenticated;
grant select, insert, update on public.clients, public.profiles to authenticated;
grant select on public.audit_log to authenticated;

create policy clients_select on public.clients for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter', 'accounts')
  or ((select private.my_role()) = 'client_hr' and id = (select private.my_client_id()))
);
create policy clients_insert on public.clients for insert to authenticated
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));
create policy clients_update on public.clients for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager'))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));

create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid()) or (select private.my_role()) = 'super_admin'
);
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select private.my_role()) = 'super_admin');
create policy profiles_update on public.profiles for update to authenticated
  using ((select private.my_role()) = 'super_admin')
  with check ((select private.my_role()) = 'super_admin');

create policy audit_log_select on public.audit_log for select to authenticated
  using ((select private.my_role()) = 'super_admin');
