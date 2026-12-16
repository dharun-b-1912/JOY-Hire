alter table public.applications drop constraint applications_stage_check;
alter table public.applications add constraint applications_stage_check check (stage in ('registered', 'screening_pending', 'shortlisted', 'interview_scheduled', 'interview_completed', 'selected', 'offer_released', 'joining_pending', 'joined', 'rejected', 'not_interested', 'offer_declined', 'no_show'));

create or replace function private.move_application(p_id uuid, p_from text, p_to text, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  steps constant text[] := array['registered', 'screening_pending', 'shortlisted', 'interview_scheduled', 'interview_completed', 'selected', 'offer_released', 'joining_pending'];
  outcomes constant text[] := array['rejected', 'not_interested', 'offer_declined', 'no_show'];
  current_stage text; owner uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select a.stage, v.recruiter_id into current_stage, owner
  from public.applications a join public.vacancies v on v.id = a.vacancy_id
  where a.id = p_id for update of a;
  if not found or (role = 'recruiter' and owner is distinct from auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if current_stage is distinct from p_from then
    raise exception 'stale';
  end if;
  if current_stage = any (outcomes) or current_stage = 'joined' then
    raise exception 'this application is closed' using errcode = '23514';
  end if;
  if p_to = any (outcomes) then
    if coalesce(btrim(p_remarks), '') = '' then
      raise exception 'remarks are required' using errcode = '23514';
    end if;
  elsif array_position(steps, p_to) is distinct from array_position(steps, p_from) + 1 then
    raise exception 'that move is not allowed' using errcode = '23514';
  end if;
  update public.applications set stage = p_to where id = p_id;
  insert into public.application_events (application_id, from_stage, to_stage, remarks, actor)
  values (p_id, p_from, p_to, nullif(btrim(p_remarks), ''), auth.uid());
end
$$;

create sequence public.placement_code_seq;

create table public.placements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default private.next_code('PLC', 'public.placement_code_seq', 6),
  application_id uuid not null references public.applications (id),
  candidate_id uuid not null references public.candidates (id),
  client_id uuid not null references public.clients (id),
  vacancy_id uuid not null references public.vacancies (id),
  recruiter_id uuid references public.profiles (id),
  employee_name text not null,
  employee_code text,
  joining_date date not null,
  end_date date,
  retention_days int check (retention_days > 0),
  replacement_policy text check (replacement_policy in ('A', 'B', 'C')),
  status text not null default 'pending_approval' check (status in ('pending_approval', 'live', 'completed', 'left_early', 'rejected')),
  last_working_date date,
  submitted_by uuid not null references public.profiles (id),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_remarks text,
  created_at timestamptz not null default now(),
  check (status in ('pending_approval', 'rejected') or (end_date is not null and retention_days is not null))
);
create unique index placements_application_key on public.placements (application_id) where status <> 'rejected';
create index placements_application_idx on public.placements (application_id);
create index placements_candidate_idx on public.placements (candidate_id);
create index placements_client_idx on public.placements (client_id);
create index placements_vacancy_idx on public.placements (vacancy_id);
create index placements_recruiter_idx on public.placements (recruiter_id);
create index placements_submitted_by_idx on public.placements (submitted_by);
create index placements_decided_by_idx on public.placements (decided_by);

-- Money lives in its own table so recruiters get no row at all.
create table public.placement_fees (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null unique references public.placements (id),
  annual_ctc numeric(12,2) not null check (annual_ctc > 0),
  fee_percent numeric(6,3),
  fee numeric(12,2),
  agreement_id uuid references public.client_agreements (id),
  agreement_version int,
  gst_applicable boolean
);
create index placement_fees_agreement_idx on public.placement_fees (agreement_id);

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements (id),
  kind text not null check (kind in ('fee', 'secured', 'reversal', 'correction')),
  amount numeric(12,2) not null,
  reverses_id uuid references public.ledger_entries (id),
  reason text,
  actor uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index ledger_entries_placement_idx on public.ledger_entries (placement_id);
create index ledger_entries_reverses_idx on public.ledger_entries (reverses_id);
create index ledger_entries_actor_idx on public.ledger_entries (actor);
create unique index ledger_one_fee on public.ledger_entries (placement_id) where kind = 'fee';
create unique index ledger_one_secured on public.ledger_entries (placement_id) where kind = 'secured';
create unique index ledger_one_reversal on public.ledger_entries (placement_id) where kind = 'reversal';

create trigger audit after insert or update or delete on public.placements for each row execute function private.audit();
create trigger audit after insert or update or delete on public.placement_fees for each row execute function private.audit();
create trigger audit after insert or update or delete on public.ledger_entries for each row execute function private.audit();

alter table public.placements enable row level security;
alter table public.placement_fees enable row level security;
alter table public.ledger_entries enable row level security;
revoke all on public.placements, public.placement_fees, public.ledger_entries from anon, authenticated;
revoke all on sequence public.placement_code_seq from anon, authenticated;
grant select on public.placements, public.placement_fees, public.ledger_entries to authenticated;

create policy placements_select on public.placements for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts')
  or ((select private.my_role()) = 'recruiter' and recruiter_id = (select auth.uid())));
create policy placement_fees_select on public.placement_fees for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts'));
create policy ledger_select on public.ledger_entries for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts'));

create function private.submit_joining(p_application uuid, p_joining date, p_annual_ctc numeric, p_employee_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  a record; new_id uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select ap.stage, ap.candidate_id, ap.vacancy_id, v.client_id, v.recruiter_id, c.full_name into a
  from public.applications ap
  join public.vacancies v on v.id = ap.vacancy_id
  join public.candidates c on c.id = ap.candidate_id
  where ap.id = p_application for update of ap;
  if not found or (role = 'recruiter' and a.recruiter_id is distinct from auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if a.stage <> 'joining_pending' then
    raise exception 'not joining pending';
  end if;
  if p_joining is null or p_joining > (now() at time zone 'Asia/Kolkata')::date
     or p_annual_ctc is null or p_annual_ctc <= 0 then
    raise exception 'invalid joining details' using errcode = '23514';
  end if;
  insert into public.placements (application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, employee_code, joining_date, submitted_by)
  values (p_application, a.candidate_id, a.client_id, a.vacancy_id, a.recruiter_id, a.full_name, nullif(btrim(p_employee_code), ''), p_joining, auth.uid())
  returning id into new_id;
  insert into public.placement_fees (placement_id, annual_ctc) values (new_id, p_annual_ctc);
  return new_id;
end
$$;

create function private.decide_joining(p_placement uuid, p_approve boolean, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.placements; v public.vacancies; t record; stage_now text; amount numeric(12,2);
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.placements where id = p_placement for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p.status <> 'pending_approval' then raise exception 'already decided'; end if;
  if p_approve is null then raise exception 'invalid decision' using errcode = '23514'; end if;
  if not p_approve then
    if coalesce(btrim(p_remarks), '') = '' then
      raise exception 'remarks are required' using errcode = '23514';
    end if;
    update public.placements set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_remarks = btrim(p_remarks) where id = p.id;
    return;
  end if;

  -- Locking the vacancy serialises approvals for its last open position.
  select * into v from public.vacancies where id = p.vacancy_id for update;
  if (select count(*) from public.placements where vacancy_id = v.id and status in ('live', 'completed')) >= v.headcount then
    raise exception 'vacancy full';
  end if;
  select stage into stage_now from public.applications where id = p.application_id for update;
  if stage_now <> 'joining_pending' then raise exception 'not joining pending'; end if;
  select * into t from public.resolve_terms(v.client_id, p.joining_date, v.department, v.branch_id, v.job_category);
  if t.agreement_id is null then raise exception 'no terms'; end if;

  update public.placement_fees f
  set fee_percent = t.fee_percent, fee = round(f.annual_ctc * t.fee_percent / 100, 2), agreement_id = t.agreement_id,
      agreement_version = t.version,
      gst_applicable = (select gst_applicable from public.client_agreements where id = t.agreement_id)
  where f.placement_id = p.id
  returning f.fee into amount;
  update public.placements
  set status = 'live', retention_days = t.retention_days, replacement_policy = t.replacement_policy,
      end_date = p.joining_date + t.retention_days - 1,
      decided_by = auth.uid(), decided_at = now(), decision_remarks = nullif(btrim(p_remarks), '')
  where id = p.id;
  insert into public.ledger_entries (placement_id, kind, amount, actor) values (p.id, 'fee', amount, auth.uid());
  update public.applications set stage = 'joined' where id = p.application_id;
  insert into public.application_events (application_id, from_stage, to_stage, actor)
  values (p.application_id, 'joining_pending', 'joined', auth.uid());
end
$$;

create function public.submit_joining(p_application uuid, p_joining date, p_annual_ctc numeric, p_employee_code text) returns uuid
language sql security invoker set search_path = '' as $$ select private.submit_joining(p_application, p_joining, p_annual_ctc, p_employee_code) $$;
create function public.decide_joining(p_placement uuid, p_approve boolean, p_remarks text) returns void
language sql security invoker set search_path = '' as $$ select private.decide_joining(p_placement, p_approve, p_remarks) $$;

revoke execute on function private.submit_joining(uuid, date, numeric, text), public.submit_joining(uuid, date, numeric, text),
  private.decide_joining(uuid, boolean, text), public.decide_joining(uuid, boolean, text) from public, anon;
grant execute on function private.submit_joining(uuid, date, numeric, text), public.submit_joining(uuid, date, numeric, text),
  private.decide_joining(uuid, boolean, text), public.decide_joining(uuid, boolean, text) to authenticated;
