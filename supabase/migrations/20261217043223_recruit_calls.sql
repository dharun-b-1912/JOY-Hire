create table public.call_leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (btrim(full_name) <> '' and length(full_name) <= 200),
  mobile text not null unique check (mobile ~ '^[6-9][0-9]{9}$'),
  job_role text check (length(job_role) <= 200),
  location text check (length(location) <= 200),
  language text check (length(language) <= 200),
  source text check (length(source) <= 200),
  vacancy_id uuid references public.vacancies (id),
  recruiter_id uuid references public.profiles (id),
  round int not null default 1 check (round between 1 and 5),
  status text not null default 'new' check (status in ('new', 'interested', 'interview_scheduled', 'callback', 'no_answer', 'offer_accepted', 'joined', 'not_interested', 'offer_declined', 'wrong_number', 'do_not_contact')),
  next_call_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index call_leads_recruiter_idx on public.call_leads (recruiter_id);
create index call_leads_vacancy_idx on public.call_leads (vacancy_id);
create index call_leads_created_by_idx on public.call_leads (created_by);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.call_leads (id),
  recruiter_id uuid not null references public.profiles (id),
  round int not null default 1 check (round between 1 and 5),
  mode text not null default 'phone' check (mode in ('phone', 'exotel', 'whatsapp', 'other')),
  outcome text check (outcome in ('interested', 'interview_scheduled', 'callback', 'no_answer', 'offer_accepted', 'joined', 'not_interested', 'offer_declined', 'wrong_number', 'do_not_contact')),
  duration_min int check (duration_min between 0 and 600),
  remarks text check (length(remarks) <= 5000),
  follow_up_at timestamptz,
  recording_url text check (recording_url ~ '^https://' and length(recording_url) <= 2000),
  recording_permission boolean not null default false,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  verdict text check (verdict in ('pass', 'coaching', 'escalated')),
  checks text[] not null default '{}' check (checks <@ array['intro', 'job', 'professional', 'screening', 'remarks']),
  feedback text check (length(feedback) <= 5000),
  audited_by uuid references public.profiles (id),
  audited_at timestamptz
);
create index calls_lead_idx on public.calls (lead_id);
create index calls_recruiter_idx on public.calls (recruiter_id);
create index calls_audited_by_idx on public.calls (audited_by);

create trigger audit after insert or update or delete on public.call_leads for each row execute function private.audit();
create trigger audit after insert or update or delete on public.calls for each row execute function private.audit();

alter table public.call_leads enable row level security;
alter table public.calls enable row level security;
revoke all on public.call_leads, public.calls from anon, authenticated;
grant select on public.call_leads, public.calls to authenticated;
grant insert (full_name, mobile, job_role, location, language, source, vacancy_id, recruiter_id) on public.call_leads to authenticated;
grant update (recruiter_id, status, next_call_at) on public.call_leads to authenticated;

create policy calls_select on public.calls for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager')
  or ((select private.my_role()) = 'recruiter' and recruiter_id = (select auth.uid()))
  or ((select private.my_role()) = 'auditor' and submitted_at is not null));
create policy call_leads_select on public.call_leads for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager')
  or ((select private.my_role()) = 'recruiter' and recruiter_id = (select auth.uid()))
  or ((select private.my_role()) = 'auditor' and exists (
    select 1 from public.calls c where c.lead_id = call_leads.id and c.submitted_at is not null)));
create policy call_leads_insert on public.call_leads for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager')
  or ((select private.my_role()) = 'recruiter' and recruiter_id = (select auth.uid())));
create policy call_leads_update on public.call_leads for update to authenticated
  using ((select private.my_role()) in ('super_admin', 'hr_manager'))
  with check ((select private.my_role()) in ('super_admin', 'hr_manager'));

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (select private.my_role()) = 'super_admin'
  or ((select private.my_role()) in ('hr_manager', 'management', 'auditor') and role = 'recruiter'));

-- The only way a call is written. Definer, because a submitted call also moves the lead, which a recruiter may not edit directly.
create function private.save_call(p_lead uuid, p_call uuid, p_submit boolean, p_mode text, p_outcome text, p_round int,
  p_duration int, p_remarks text, p_follow_up timestamptz, p_recording text, p_permission boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce((select private.my_role())::text, '');
  me uuid := (select auth.uid());
  lead public.call_leads;
  call_id uuid;
  advances boolean := p_outcome in ('interested', 'interview_scheduled', 'offer_accepted');
  closes boolean := p_outcome in ('joined', 'not_interested', 'offer_declined', 'wrong_number', 'do_not_contact');
begin
  select * into lead from public.call_leads where id = p_lead for update;
  if lead.id is null or not (role in ('super_admin', 'hr_manager') or (role = 'recruiter' and lead.recruiter_id is not distinct from me)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if lead.status = 'do_not_contact' then
    raise exception 'this person asked not to be contacted' using errcode = '23514';
  end if;
  if p_submit and (p_outcome is null or coalesce(btrim(p_remarks), '') = ''
      or (p_outcome in ('callback', 'interview_scheduled') and p_follow_up is null)) then
    raise exception 'outcome, remarks or next call time is missing' using errcode = '23514';
  end if;
  if p_call is null then
    insert into public.calls (lead_id, recruiter_id, round, mode, outcome, duration_min, remarks, follow_up_at, recording_url, recording_permission, submitted_at)
    values (p_lead, me, p_round, p_mode, p_outcome, p_duration, p_remarks, p_follow_up, p_recording, coalesce(p_permission, false), case when p_submit then now() end)
    returning id into call_id;
  else
    update public.calls set round = p_round, mode = p_mode, outcome = p_outcome, duration_min = p_duration, remarks = p_remarks,
      follow_up_at = p_follow_up, recording_url = p_recording, recording_permission = coalesce(p_permission, false), submitted_at = case when p_submit then now() end
    where id = p_call and lead_id = p_lead and recruiter_id = me and submitted_at is null
    returning id into call_id;
    if call_id is null then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  if p_submit then
    update public.call_leads set status = p_outcome,
      round = case when advances then least(p_round + 1, 5) else p_round end,
      next_call_at = case when closes then null
        else coalesce(p_follow_up, (((now() at time zone 'Asia/Kolkata')::date + 1) + time '10:00') at time zone 'Asia/Kolkata') end
    where id = p_lead;
  end if;
  return call_id;
end
$$;

create function private.audit_call(p_call uuid, p_verdict text, p_checks text[], p_feedback text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select private.my_role())::text, '') not in ('super_admin', 'hr_manager', 'auditor') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_verdict is null or coalesce(btrim(p_feedback), '') = '' then
    raise exception 'a decision and feedback are required' using errcode = '23514';
  end if;
  update public.calls set verdict = p_verdict, checks = coalesce(p_checks, '{}'), feedback = btrim(p_feedback), audited_by = (select auth.uid()), audited_at = now()
  where id = p_call and submitted_at is not null and verdict is null and recruiter_id <> (select auth.uid());
  if not found then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end
$$;

create function public.save_call(p_lead uuid, p_call uuid, p_submit boolean, p_mode text, p_outcome text, p_round int,
  p_duration int, p_remarks text, p_follow_up timestamptz, p_recording text, p_permission boolean)
returns uuid language sql set search_path = '' as $$
  select private.save_call(p_lead, p_call, p_submit, p_mode, p_outcome, p_round, p_duration, p_remarks, p_follow_up, p_recording, p_permission) $$;
create function public.audit_call(p_call uuid, p_verdict text, p_checks text[], p_feedback text)
returns void language sql set search_path = '' as $$ select private.audit_call(p_call, p_verdict, p_checks, p_feedback) $$;

revoke execute on function
  private.save_call(uuid, uuid, boolean, text, text, int, int, text, timestamptz, text, boolean), private.audit_call(uuid, text, text[], text),
  public.save_call(uuid, uuid, boolean, text, text, int, int, text, timestamptz, text, boolean), public.audit_call(uuid, text, text[], text)
  from public, anon;
grant execute on function
  private.save_call(uuid, uuid, boolean, text, text, int, int, text, timestamptz, text, boolean), private.audit_call(uuid, text, text[], text),
  public.save_call(uuid, uuid, boolean, text, text, int, int, text, timestamptz, text, boolean), public.audit_call(uuid, text, text[], text)
  to authenticated;
