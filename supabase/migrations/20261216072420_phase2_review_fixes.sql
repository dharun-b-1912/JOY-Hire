create or replace function private.submit_exit(p_placement uuid, p_last_day date, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  role text := coalesce(private.my_role()::text, '');
  p public.placements; new_id uuid;
begin
  if auth.uid() is null or role not in ('super_admin', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.placements where id = p_placement for update;
  if not found or (role = 'recruiter' and p.recruiter_id is distinct from auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p.status not in ('live', 'completed') then raise exception 'not live'; end if;
  if p_last_day is null or p_last_day < p.joining_date or p_last_day > (now() at time zone 'Asia/Kolkata')::date
     or coalesce(btrim(p_reason), '') = '' then
    raise exception 'invalid exit details' using errcode = '23514';
  end if;
  if p.status = 'live' and p_last_day > p.end_date then raise exception 'confirm completion first'; end if;
  -- Otherwise the fee would stay secured for someone who never completed.
  if p.status = 'completed' and p_last_day < p.end_date then raise exception 'exit inside completed guarantee'; end if;
  insert into public.placement_exits (placement_id, last_working_date, reason, submitted_by)
  values (p.id, p_last_day, btrim(p_reason), auth.uid())
  returning id into new_id;
  return new_id;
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
  -- A date-only correction posts a zero entry so its reason is kept too.
  if new_fee <> f.fee or p_joining <> p.joining_date then
    insert into public.ledger_entries (placement_id, kind, amount, reason, actor)
    values (p.id, 'correction', new_fee - f.fee, btrim(p_reason), auth.uid());
  end if;
end
$$;
