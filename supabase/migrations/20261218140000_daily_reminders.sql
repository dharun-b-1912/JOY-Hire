-- One row per day an email went out; also the lock that stops a second send.
create table public.reminder_runs (
  day date primary key,
  recipients int not null default 0,
  at timestamptz not null default now()
);
alter table public.reminder_runs enable row level security;
revoke all on public.reminder_runs from anon, authenticated;

-- 08:00 India time every day. The function does nothing until a sending account is set up.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('daily-reminders', '30 2 * * *', $$
  select net.http_post(url := 'https://pfubogygtpfleigqnkqt.supabase.co/functions/v1/daily-reminders', body := '{}'::jsonb)
$$);
