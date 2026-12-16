create table public.export_log (
  id uuid primary key default gen_random_uuid(),
  report text not null check (length(report) between 1 and 100),
  params jsonb not null default '{}',
  actor uuid not null default auth.uid() references public.profiles (id),
  at timestamptz not null default now()
);
create index export_log_actor_idx on public.export_log (actor);
alter table public.export_log enable row level security;
revoke all on public.export_log from anon, authenticated;
grant select on public.export_log to authenticated;
grant insert (report, params) on public.export_log to authenticated;
create policy export_log_insert on public.export_log for insert to authenticated
  with check (actor = (select auth.uid()) and (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts'));
create policy export_log_select on public.export_log for select to authenticated
  using ((select private.my_role()) = 'super_admin');
