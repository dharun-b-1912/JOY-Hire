-- Joining and fee tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: PLACEMENT_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; bare uuid; va uuid; vb uuid; vn uuid; c1 uuid; c2 uuid; a1 uuid; a2 uuid; ab uuid; an uuid; p1 uuid; p2 uuid; pn uuid;
  n int; t text; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'With terms') returning id into cl;
  insert into public.clients (code, name) values ('T-P2', 'No terms') returning id into bare;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2026-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'Operator', 1, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V2', cl, 'P', 'Helper', 1, rb) returning id into vb;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V3', bare, 'P', 'Guard', 1, ra) returning id into vn;
  insert into public.candidates (code, full_name, mobile) values ('T-C1', 'One', '6999999911') returning id into c1;
  insert into public.candidates (code, full_name, mobile) values ('T-C2', 'Two', '6999999912') returning id into c2;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c1, va, 'joining_pending') returning id into a1;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c2, va, 'joining_pending') returning id into a2;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c1, vb, 'joining_pending') returning id into ab;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c1, vn, 'joining_pending') returning id into an;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  p1 := public.submit_joining(a1, date '2026-09-01', 360000, 'E1');
  p2 := public.submit_joining(a2, date '2026-09-01', 360000, null);
  pn := public.submit_joining(an, date '2026-09-01', 360000, null);
  begin
    perform public.submit_joining(ab, date '2026-09-01', 360000, null);
    failed := failed || 'recruiter recorded a joining on another''s vacancy'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.decide_joining(p1, true, null);
    failed := failed || 'recruiter approved a joining'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.placements where id = p1;
  if n <> 1 then failed := failed || 'recruiter cannot read own placement'::text; end if;
  select count(*) into n from public.placement_fees;
  if n <> 0 then failed := failed || 'recruiter can read CTC/fees'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.submit_joining(a1, date '2026-09-01', 360000, null);
    failed := failed || 'the same joining was recorded twice'::text;
  exception when unique_violation then null;
  end;
  begin
    perform public.decide_joining(pn, true, null);
    failed := failed || 'approved with no client terms'::text;
  exception when others then
    if sqlerrm <> 'no terms' then failed := failed || ('no terms raised: ' || sqlerrm); end if;
  end;
  perform public.decide_joining(p1, true, null);
  if not exists (select 1 from public.placements where id = p1 and status = 'live' and end_date = date '2026-11-29' and retention_days = 90) then
    failed := failed || 'placement is not live until 2026-11-29'::text;
  end if;
  if not exists (select 1 from public.placement_fees where placement_id = p1 and fee = 29988.00 and fee_percent = 8.33 and agreement_version = 1) then
    failed := failed || 'fee snapshot is not 29988.00 at 8.33'::text;
  end if;
  if not exists (select 1 from public.applications where id = a1 and stage = 'joined') then
    failed := failed || 'application did not move to joined'::text;
  end if;
  begin
    perform public.decide_joining(p1, true, null);
    failed := failed || 'a joining was approved twice'::text;
  exception when others then
    if sqlerrm <> 'already decided' then failed := failed || ('second approval raised: ' || sqlerrm); end if;
  end;
  select count(*) into n from public.ledger_entries where placement_id = p1 and kind = 'fee';
  if n <> 1 then failed := failed || ('expected one fee entry, got ' || n); end if;
  begin
    perform public.move_application(a1, 'joined', 'rejected', 'oops');
    failed := failed || 'a joined application was moved to rejected'::text;
  exception when check_violation then null;
  end;
  begin
    perform public.decide_joining(p2, true, null);
    failed := failed || 'vacancy was overfilled'::text;
  exception when others then
    if sqlerrm <> 'vacancy full' then failed := failed || ('overfill raised: ' || sqlerrm); end if;
  end;
  perform public.decide_joining(p2, false, 'wrong person');
  if not exists (select 1 from public.placements where id = p2 and status = 'rejected') then
    failed := failed || 'rejection was not recorded'::text;
  end if;
  perform public.create_agreement(cl, '{"effective_from":"2026-01-02","fee_percent":15,"retention_days":30}', '[]');
  if not exists (select 1 from public.placements p join public.placement_fees f on f.placement_id = p.id where p.id = p1 and p.end_date = date '2026-11-29' and f.fee = 29988.00) then
    failed := failed || 'new client terms changed an existing placement'::text;
  end if;
  foreach t in array array[
    'update public.placements set status = ''completed''',
    'update public.placement_fees set fee = 1',
    'update public.ledger_entries set amount = 1',
    'delete from public.ledger_entries',
    format('insert into public.ledger_entries (placement_id, kind, amount, actor) values (%L, ''fee'', 1, %L)', p1, hr)
  ] loop
    begin
      execute t;
      failed := failed || ('allowed directly: ' || t);
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ledger_entries;
  if n <> 0 then failed := failed || 'recruiter can read the ledger'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.placements where id = p1;
  if n <> 0 then failed := failed || 'recruiter can read another''s placement'::text; end if;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'PLACEMENT_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'PLACEMENT_TESTS_PASSED';
end
$test$;
