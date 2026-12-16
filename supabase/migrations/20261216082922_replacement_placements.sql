-- Raises unless someone could join this case on that day. Used when recording and again when approving.
create function private.check_replacement_joining(c public.replacement_cases, p_joining date) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if c.status <> 'open' then raise exception 'case not open'; end if;
  if p_joining is null or p_joining > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'invalid joining details' using errcode = '23514';
  end if;
  if p_joining <= (select max(last_working_date) from public.placements
                   where (id = c.original_placement_id or replacement_case_id = c.id) and status in ('left_early', 'completed')) then
    raise exception 'joining before seat was free';
  end if;
  if c.policy = 'A' then
    if p_joining > (select end_date from public.placements where id = c.original_placement_id) then
      raise exception 'joining after original end';
    end if;
  elsif p_joining > c.deadline then
    raise exception 'joining after deadline';
  end if;
end
$$;
revoke execute on function private.check_replacement_joining(public.replacement_cases, date) from public, anon, authenticated;

create function private.submit_replacement_joining(p_case uuid, p_application uuid, p_joining date, p_employee_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  c public.replacement_cases; a record; new_id uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into c from public.replacement_cases where id = p_case;
  if not found or (role = 'recruiter' and c.recruiter_id is distinct from auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select ap.stage, ap.candidate_id, ap.vacancy_id, v.recruiter_id, cand.full_name into a
  from public.applications ap
  join public.vacancies v on v.id = ap.vacancy_id
  join public.candidates cand on cand.id = ap.candidate_id
  where ap.id = p_application for update of ap;
  if not found or a.vacancy_id <> c.vacancy_id or a.stage <> 'joining_pending' then
    raise exception 'not joining pending';
  end if;
  perform private.check_replacement_joining(c, p_joining);
  insert into public.placements (application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, employee_code, joining_date, submitted_by, replacement_case_id, attempt)
  values (p_application, a.candidate_id, c.client_id, c.vacancy_id, coalesce(c.recruiter_id, a.recruiter_id), a.full_name, nullif(btrim(p_employee_code), ''), p_joining, auth.uid(), c.id,
          1 + coalesce((select max(attempt) from public.placements where replacement_case_id = c.id and status <> 'rejected'), 0))
  returning id into new_id;
  return new_id;
end
$$;

create function public.submit_replacement_joining(p_case uuid, p_application uuid, p_joining date, p_employee_code text) returns uuid
language sql security invoker set search_path = '' as $$ select private.submit_replacement_joining(p_case, p_application, p_joining, p_employee_code) $$;
revoke execute on function private.submit_replacement_joining(uuid, uuid, date, text), public.submit_replacement_joining(uuid, uuid, date, text) from public, anon;
grant execute on function private.submit_replacement_joining(uuid, uuid, date, text), public.submit_replacement_joining(uuid, uuid, date, text) to authenticated;

create or replace function private.decide_joining(p_placement uuid, p_approve boolean, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.placements; v public.vacancies; c public.replacement_cases; t record;
  stage_now text; amount numeric(12,2); taken int; served int; last_day date;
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
  select count(*) into taken from public.placements where vacancy_id = v.id and status in ('live', 'completed');
  if taken >= v.headcount then raise exception 'vacancy full'; end if;
  select stage into stage_now from public.applications where id = p.application_id for update;
  if stage_now <> 'joining_pending' then raise exception 'not joining pending'; end if;

  if p.replacement_case_id is not null then
    select * into c from public.replacement_cases where id = p.replacement_case_id for update;
    perform private.check_replacement_joining(c, p.joining_date);
    select coalesce(sum(last_working_date - joining_date + 1), 0) into served
    from public.placements where (id = c.original_placement_id or replacement_case_id = c.id) and status = 'left_early';
    last_day := case c.policy
      when 'A' then (select end_date from public.placements where id = c.original_placement_id)
      when 'B' then p.joining_date + c.retention_days - 1
      -- at least one day is always owed, e.g. when the previous person left on their last day without completing it
      else p.joining_date + (c.retention_days - least(served, c.retention_days - 1)) - 1
    end;
    update public.placements
    set status = 'live', replacement_policy = c.policy, end_date = last_day, retention_days = last_day - p.joining_date + 1,
        decided_by = auth.uid(), decided_at = now(), decision_remarks = nullif(btrim(p_remarks), '')
    where id = p.id;
    update public.replacement_cases set status = 'joined' where id = c.id;
  else
    if taken + (select count(*) from public.replacement_cases where vacancy_id = v.id and status = 'open') >= v.headcount then
      raise exception 'replacement open';
    end if;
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
  end if;

  update public.applications set stage = 'joined' where id = p.application_id;
  insert into public.application_events (application_id, from_stage, to_stage, actor)
  values (p.application_id, 'joining_pending', 'joined', auth.uid());
end
$$;

create or replace function private.secure_placement(p_placement uuid, p_evidence uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare case_id uuid;
begin
  if not exists (
    select 1 from public.placement_evidence e
    join storage.objects o on o.bucket_id = 'evidence' and o.name = e.path
    where e.id = p_evidence and e.placement_id = p_placement
  ) then
    raise exception 'evidence required';
  end if;
  update public.placements set status = 'completed' where id = p_placement returning replacement_case_id into case_id;
  if case_id is not null then
    -- A replacement earns nothing by itself; the reversed fee comes back only through an approved recovery.
    update public.replacement_cases set status = 'completed' where id = case_id;
  else
    insert into public.ledger_entries (placement_id, kind, amount, actor)
    select p_placement, 'secured', sum(amount), auth.uid()
    from public.ledger_entries where placement_id = p_placement and kind in ('fee', 'correction');
  end if;
end
$$;

create or replace function private.correct_placement(p_placement uuid, p_joining date, p_annual_ctc numeric, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.placements; f public.placement_fees; new_fee numeric(12,2);
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') <> 'super_admin' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.placements where id = p_placement for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p.replacement_case_id is not null then raise exception 'replacement attempt'; end if;
  if p.status <> 'live' then raise exception 'not live'; end if;
  if exists (select 1 from public.placement_exits where placement_id = p.id and status = 'pending') then
    raise exception 'exit pending';
  end if;
  if coalesce(btrim(p_reason), '') = '' or p_joining is null or p_joining > (now() at time zone 'Asia/Kolkata')::date
     or p_annual_ctc is null or p_annual_ctc <= 0 then
    raise exception 'invalid correction' using errcode = '23514';
  end if;
  select * into f from public.placement_fees where placement_id = p.id for update;
  -- From the snapshot taken at approval, never from the client's current terms.
  new_fee := round(p_annual_ctc * f.fee_percent / 100, 2);
  update public.placements set joining_date = p_joining, end_date = p_joining + p.retention_days - 1 where id = p.id;
  update public.placement_fees set annual_ctc = p_annual_ctc, fee = new_fee where id = f.id;
  -- The reason lives on the ledger (hidden from recruiters), never on the placement row: it may name the CTC.
  if new_fee <> f.fee or p_joining <> p.joining_date then
    insert into public.ledger_entries (placement_id, kind, amount, reason, actor)
    values (p.id, 'correction', new_fee - f.fee, btrim(p_reason), auth.uid());
  end if;
end
$$;

create or replace function private.move_application(p_id uuid, p_from text, p_to text, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  steps constant text[] := array['registered', 'screening_pending', 'shortlisted', 'interview_scheduled', 'interview_completed', 'selected', 'offer_released', 'joining_pending'];
  outcomes constant text[] := array['rejected', 'not_interested', 'offer_declined', 'no_show'];
  current_stage text; owner uuid; vacancy uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select a.stage, v.recruiter_id, v.id into current_stage, owner, vacancy
  from public.applications a join public.vacancies v on v.id = a.vacancy_id
  where a.id = p_id for update of a;
  if not found or (role = 'recruiter' and owner is distinct from auth.uid()
      and not exists (select 1 from public.replacement_cases c where c.vacancy_id = vacancy and c.recruiter_id = auth.uid() and c.status = 'open')) then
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
