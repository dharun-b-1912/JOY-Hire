-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: REPLACEMENT_CASE_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; va uuid; c uuid; a uuid; p uuid[] := '{}'; pid uuid; e uuid; ev uuid; cs uuid;
  j date := (now() at time zone 'Asia/Kolkata')::date - 120;
  n int; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'x') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from) values (cl, 1, '2020-01-01');
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'O', 9, ra) returning id into va;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  for i in 1..2 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999994' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into a;
    pid := public.submit_joining(a, j, 360000, null);
    perform public.decide_joining(pid, true, null);
    p := p || pid;
  end loop;
  e := public.submit_exit(p[1], j + 44, 'left');
  perform public.decide_exit(e, true, null, null, null);
  insert into storage.objects (bucket_id, name) values ('evidence', p[2] || '/letter');
  insert into public.placement_evidence (placement_id, path) values (p[2], p[2] || '/letter') returning id into ev;
  perform public.confirm_completion(p[2], ev, null);
  e := public.submit_exit(p[2], j + 110, 'later');
  perform public.decide_exit(e, true, null, null, null);

  select count(*) into n from public.replacement_cases where original_placement_id = any (p);
  if n <> 1 then failed := failed || ('expected one case, got ' || n); end if;
  select id into cs from public.replacement_cases where original_placement_id = p[1] and status = 'open' and policy = 'C' and retention_days = 90 and deadline = j + 74;
  if cs is null then failed := failed || 'case is not open, policy C, 90 days, deadline last day + 30'::text; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.replacement_cases;
  if n <> 0 then failed := failed || 'recruiter sees a case before being assigned'::text; end if;
  select count(*) into n from public.vacancies where id = va;
  if n <> 0 then failed := failed || 'recruiter sees an unrelated vacancy'::text; end if;
  begin
    perform public.assign_replacement(cs, rb);
    failed := failed || 'recruiter assigned a case'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.close_replacement(cs, 'nope');
    failed := failed || 'recruiter closed a case'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.assign_replacement(cs, hr);
    failed := failed || 'a case was assigned to someone who is not a recruiter'::text;
  exception when check_violation then null;
  end;
  perform public.assign_replacement(cs, rb);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.replacement_cases where id = cs;
  if n <> 1 then failed := failed || 'assigned recruiter cannot see the case'::text; end if;
  select count(*) into n from public.vacancies where id = va;
  if n <> 1 then failed := failed || 'assigned recruiter cannot see the vacancy'::text; end if;
  select count(*) into n from public.placements where id = p[1];
  if n <> 1 then failed := failed || 'assigned recruiter cannot see who left'::text; end if;
  select count(*) into n from public.placements where id = p[2];
  if n <> 0 then failed := failed || 'assigned recruiter sees an unrelated placement'::text; end if;
  select count(*) into n from public.ledger_entries;
  if n <> 0 then failed := failed || 'assigned recruiter sees the ledger'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.close_replacement(cs, '  ');
    failed := failed || 'case closed without a reason'::text;
  exception when check_violation then null;
  end;
  perform public.close_replacement(cs, 'client cancelled the role');
  if not exists (select 1 from public.replacement_cases where id = cs and status = 'not_filled') then
    failed := failed || 'case is not closed as not_filled'::text;
  end if;
  begin
    perform public.close_replacement(cs, 'again');
    failed := failed || 'a closed case was closed again'::text;
  exception when others then
    if sqlerrm <> 'case not open' then failed := failed || ('second close raised: ' || sqlerrm); end if;
  end;
  reset role;

  if cardinality(failed) > 0 then raise exception 'REPLACEMENT_CASE_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'REPLACEMENT_CASE_TESTS_PASSED';
end
$test$;
