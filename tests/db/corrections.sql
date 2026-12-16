-- Correction tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: CORRECTION_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ad constant uuid := '00000000-0000-4000-8000-0000000000f4';
  cl uuid; va uuid; c uuid; a uuid; p1 uuid; e uuid;
  j date := (now() at time zone 'Asia/Kolkata')::date - 60;
  n int; s numeric; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ad, 'ad@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ad, 'Admin', 'super_admin');
  insert into public.clients (code, name) values ('T-P1', 'With terms') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V1', cl, 'P', 'Operator', 5) returning id into va;
  insert into public.candidates (code, full_name, mobile) values ('T-C1', 'One', '6999999911') returning id into c;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into a;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  p1 := public.submit_joining(a, j, 360000, null);
  perform public.decide_joining(p1, true, null);

  set local role authenticated;
  begin
    perform public.correct_placement(p1, j, 480000, 'typo');
    failed := failed || 'HR Manager corrected a placement'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.correct_placement(p1, j, 480000, '  ');
    failed := failed || 'correction without a reason'::text;
  exception when check_violation then null;
  end;
  perform public.correct_placement(p1, j, 480000, 'CTC typed wrong');
  if not exists (select 1 from public.ledger_entries where placement_id = p1 and kind = 'correction' and amount = 9996.00 and reason = 'CTC typed wrong') then
    failed := failed || 'no correction entry of 9996'::text;
  end if;
  if not exists (select 1 from public.ledger_entries where placement_id = p1 and kind = 'fee' and amount = 29988.00) then
    failed := failed || 'the original fee entry changed'::text;
  end if;
  if not exists (select 1 from public.placement_fees where placement_id = p1 and fee = 39984.00 and annual_ctc = 480000) then
    failed := failed || 'placement fee is not 39984'::text;
  end if;
  perform public.correct_placement(p1, j + 5, 480000, 'joined five days later');
  if not exists (select 1 from public.placements where id = p1 and joining_date = j + 5 and end_date = j + 94) then
    failed := failed || 'end date did not move with the joining date'::text;
  end if;
  select count(*) into n from public.ledger_entries where placement_id = p1 and kind = 'correction';
  if n <> 2 then failed := failed || ('expected the date-only correction to leave its own entry: ' || n); end if;
  if not exists (select 1 from public.ledger_entries where placement_id = p1 and kind = 'correction' and amount = 0 and reason = 'joined five days later') then
    failed := failed || 'a date-only correction did not keep its reason on a zero entry'::text;
  end if;
  -- recruiters can read the placement row, so the reason (which may name the CTC) must not be on it
  if exists (select 1 from public.placements where id = p1 and decision_remarks is not null) then
    failed := failed || 'the correction reason was written to the placement row'::text;
  end if;
  begin
    perform public.correct_placement(p1, j + 61, 480000, 'future');
    failed := failed || 'joining date corrected into the future'::text;
  exception when check_violation then null;
  end;

  e := public.submit_exit(p1, j + 40, 'left');
  begin
    perform public.correct_placement(p1, j + 5, 500000, 'while waiting');
    failed := failed || 'corrected while an exit was waiting for approval'::text;
  exception when others then
    if sqlerrm <> 'exit pending' then failed := failed || ('pending exit raised: ' || sqlerrm); end if;
  end;
  perform public.decide_exit(e, true, null, null, null);
  if not exists (select 1 from public.ledger_entries where placement_id = p1 and kind = 'reversal' and amount = -39984.00) then
    failed := failed || 'reversal is not the corrected fee of 39984'::text;
  end if;
  select sum(amount) into s from public.ledger_entries where placement_id = p1;
  if s <> 0 then failed := failed || ('net after reversal is ' || s); end if;
  begin
    perform public.correct_placement(p1, j + 5, 360000, 'too late');
    failed := failed || 'a closed placement was corrected'::text;
  exception when others then
    if sqlerrm <> 'not live' then failed := failed || ('closed placement raised: ' || sqlerrm); end if;
  end;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'CORRECTION_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'CORRECTION_TESTS_PASSED';
end
$test$;
