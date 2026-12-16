-- Early exit tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: EXIT_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  cl uuid; va uuid; c uuid; a uuid;
  p uuid[] := '{}'; pid uuid; e1 uuid; e uuid; ev uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  j date;
  n int; s numeric; failed text[] := '{}';
begin
  j := today - 120;
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'With terms') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'Operator', 9, ra) returning id into va;
  -- 1: Day 45. 2: last day, not completed. 3: last day, completed. 4: after completion. 5: after the end, still unconfirmed.
  for i in 1..5 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999992' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into a;
    perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
    pid := public.submit_joining(a, j, 360000, null);
    perform public.decide_joining(pid, true, null);
    p := p || pid;
    insert into storage.objects (bucket_id, name) values ('evidence', pid || '/letter');
    insert into public.placement_evidence (placement_id, path) values (pid, pid || '/letter');
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  e1 := public.submit_exit(p[1], j + 44, 'family reasons');
  select count(*) into n from public.placement_exits where id = e1;
  if n <> 1 then failed := failed || 'recruiter cannot see the exit they recorded'::text; end if;
  begin
    perform public.decide_exit(e1, true, null, null, null);
    failed := failed || 'recruiter approved an exit'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.submit_exit(p[2], j - 1, 'x');
    failed := failed || 'last day before joining was accepted'::text;
  exception when check_violation then null;
  end;
  begin
    perform public.submit_exit(p[2], today + 1, 'x');
    failed := failed || 'last day in the future was accepted'::text;
  exception when check_violation then null;
  end;
  begin
    perform public.submit_exit(p[2], j + 10, '  ');
    failed := failed || 'exit without a reason was accepted'::text;
  exception when check_violation then null;
  end;
  begin
    perform public.submit_exit(p[5], j + 100, 'x');
    failed := failed || 'exit after the period was accepted before completion was confirmed'::text;
  exception when others then
    if sqlerrm <> 'confirm completion first' then failed := failed || ('after-period exit raised: ' || sqlerrm); end if;
  end;

  -- Day 45
  select id into ev from public.placement_evidence where placement_id = p[1];
  begin
    perform public.confirm_completion(p[1], ev, null);
    failed := failed || 'completion was confirmed while an early exit was waiting'::text;
  exception when others then
    if sqlerrm <> 'exit pending' then failed := failed || ('completion with pending exit raised: ' || sqlerrm); end if;
  end;
  perform public.decide_exit(e1, true, null, null, null);
  if not exists (select 1 from public.placements where id = p[1] and status = 'left_early' and last_working_date = j + 44 and replacement_required) then
    failed := failed || 'Day 45 exit is not left_early with a replacement required'::text;
  end if;
  select count(*) into n from public.ledger_entries where placement_id = p[1] and kind = 'reversal' and amount = -29988.00 and reverses_id is not null;
  if n <> 1 then failed := failed || ('expected one reversal of -29988, got ' || n); end if;
  select sum(amount) into s from public.ledger_entries where placement_id = p[1];
  if s <> 0 then failed := failed || ('Day 45 net is ' || s); end if;
  begin
    perform public.decide_exit(e1, true, null, null, null);
    failed := failed || 'an exit was approved twice'::text;
  exception when others then
    if sqlerrm <> 'already decided' then failed := failed || ('second approval raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.submit_exit(p[1], j + 50, 'again');
    failed := failed || 'a second exit was recorded for someone who already left'::text;
  exception when others then
    if sqlerrm <> 'not live' then failed := failed || ('second exit raised: ' || sqlerrm); end if;
  end;

  -- last day, client says it was not completed
  e := public.submit_exit(p[2], j + 89, 'left on day 90');
  begin
    perform public.decide_exit(e, true, null, null, null);
    failed := failed || 'a last-day exit was approved without answering whether the day was completed'::text;
  exception when others then
    if sqlerrm <> 'last day answer required' then failed := failed || ('last day null raised: ' || sqlerrm); end if;
  end;
  perform public.decide_exit(e, true, false, null, null);
  if not exists (select 1 from public.placements where id = p[2] and status = 'left_early') then
    failed := failed || 'last-day exit, not completed, is not left_early'::text;
  end if;

  -- last day, client says it was completed
  e := public.submit_exit(p[3], j + 89, 'left after day 90 shift');
  begin
    perform public.decide_exit(e, true, true, null, null);
    failed := failed || 'last day counted as completed without evidence'::text;
  exception when others then
    if sqlerrm <> 'evidence required' then failed := failed || ('last day no evidence raised: ' || sqlerrm); end if;
  end;
  select id into ev from public.placement_evidence where placement_id = p[3];
  perform public.decide_exit(e, true, true, ev, null);
  if not exists (select 1 from public.placements where id = p[3] and status = 'completed' and not replacement_required) then
    failed := failed || 'last-day exit, completed, is not completed'::text;
  end if;
  select count(*) into n from public.ledger_entries where placement_id = p[3] and kind = 'reversal';
  if n <> 0 then failed := failed || 'a completed last day was reversed'::text; end if;

  -- exit after completion
  select id into ev from public.placement_evidence where placement_id = p[4];
  perform public.confirm_completion(p[4], ev, null);
  e := public.submit_exit(p[4], j + 110, 'better offer');
  perform public.decide_exit(e, true, null, null, null);
  if not exists (select 1 from public.placements where id = p[4] and status = 'completed' and last_working_date = j + 110) then
    failed := failed || 'exit after completion did not just record the last day'::text;
  end if;
  select count(*) into n from public.ledger_entries where placement_id = p[4];
  if n <> 2 then failed := failed || ('exit after completion changed the ledger: ' || n || ' rows'); end if;

  -- a completed placement cannot take a last day inside the guarantee: the fee would stay secured
  reset role;
  insert into public.candidates (code, full_name, mobile) values ('T-C6', 'P6', '6999999926') returning id into c;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into a;
  set local role authenticated;
  pid := public.submit_joining(a, j, 360000, null);
  perform public.decide_joining(pid, true, null);
  reset role;
  insert into storage.objects (bucket_id, name) values ('evidence', pid || '/letter');
  set local role authenticated;
  insert into public.placement_evidence (placement_id, path) values (pid, pid || '/letter') returning id into ev;
  perform public.confirm_completion(pid, ev, null);
  begin
    perform public.submit_exit(pid, j + 44, 'really left on day 45');
    failed := failed || 'an exit inside the guarantee was accepted on a completed placement'::text;
  exception when others then
    if sqlerrm <> 'exit inside completed guarantee' then failed := failed || ('completed early exit raised: ' || sqlerrm); end if;
  end;

  -- rejected exit changes nothing and can be recorded again
  e := public.submit_exit(p[5], j + 20, 'wrong person');
  perform public.decide_exit(e, false, null, null, 'recorded on the wrong employee');
  if not exists (select 1 from public.placements where id = p[5] and status = 'live' and last_working_date is null) then
    failed := failed || 'a rejected exit changed the placement'::text;
  end if;
  perform public.submit_exit(p[5], j + 30, 'really left');
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'EXIT_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'EXIT_TESTS_PASSED';
end
$test$;
