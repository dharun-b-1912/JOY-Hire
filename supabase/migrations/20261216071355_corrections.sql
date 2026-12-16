create function private.correct_placement(p_placement uuid, p_joining date, p_annual_ctc numeric, p_reason text) returns void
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
  if new_fee <> f.fee then
    insert into public.ledger_entries (placement_id, kind, amount, reason, actor)
    values (p.id, 'correction', new_fee - f.fee, btrim(p_reason), auth.uid());
  end if;
  -- A date-only correction posts no money, so the reason is kept on the placement; the audit log has old and new values.
  update public.placements set decision_remarks = btrim(p_reason) where id = p.id;
end
$$;
create function public.correct_placement(p_placement uuid, p_joining date, p_annual_ctc numeric, p_reason text) returns void
language sql security invoker set search_path = '' as $$ select private.correct_placement(p_placement, p_joining, p_annual_ctc, p_reason) $$;
revoke execute on function private.correct_placement(uuid, date, numeric, text), public.correct_placement(uuid, date, numeric, text) from public, anon;
grant execute on function private.correct_placement(uuid, date, numeric, text), public.correct_placement(uuid, date, numeric, text) to authenticated;
