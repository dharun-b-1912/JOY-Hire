-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: FOLLOW_UP_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  ac constant uuid := '00000000-0000-4000-8000-0000000000f5';
  cl uuid; va uuid; vb uuid; c uuid; aid uuid; p uuid[] := '{}'; pid uuid; e uuid; n int; failed text[] := '{}';
  j date := (now() at time zone 'Asia/Kolkata')::date - 60;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid'), (ac, 'ac@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter'), (ac, 'Acc', 'accounts');
  insert into public.clients (code, name) values ('T-P1', 'x') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from) values (cl, 1, '2020-01-01');
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'O', 9, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V2', cl, 'P', 'O', 9, rb) returning id into vb;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  for i in 1..3 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999997' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, case when i = 2 then vb else va end, 'joining_pending') returning id into aid;
    pid := public.submit_joining(aid, j, 360000, null);
    perform public.decide_joining(pid, true, null);
    p := p || pid;
  end loop;
  e := public.submit_exit(p[3], j + 10, 'left');
  perform public.decide_exit(e, true, null, null, null);

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.follow_ups (placement_id, day, channel, outcome, risk) values (p[1], 1, 'call', 'working', 'low');
  begin
    insert into public.follow_ups (placement_id, day, channel, outcome, risk) values (p[2], 1, 'call', 'working', 'low');
    failed := failed || 'recruiter logged a follow-up on someone else''s placement'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.follow_ups (placement_id, day, channel, outcome, risk) values (p[3], 15, 'call', 'working', 'low');
    failed := failed || 'a follow-up was logged for someone who left'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.follow_ups (placement_id, day, channel, outcome, risk, actor) values (p[1], 3, 'call', 'working', 'low', hr);
    failed := failed || 'a follow-up was logged in someone else''s name'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.follow_ups set risk = 'high';
    failed := failed || 'a follow-up was edited'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.follow_ups;
    failed := failed || 'a follow-up was deleted'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.follow_ups;
  if n <> 0 then failed := failed || 'recruiter sees another recruiter''s follow-ups'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ac, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.follow_ups (placement_id, day, channel, outcome, risk) values (p[1], 3, 'call', 'working', 'low');
    failed := failed || 'accounts logged a follow-up'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.follow_ups;
  if n <> 0 then failed := failed || 'accounts sees follow-ups'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.follow_ups (placement_id, day, channel, outcome, risk, remarks) values (p[2], 7, 'whatsapp', 'issue', 'high', 'salary delayed');
  select count(*) into n from public.follow_ups;
  if n <> 2 then failed := failed || ('HR sees ' || n || ' follow-ups, expected 2'); end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'FOLLOW_UP_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'FOLLOW_UP_TESTS_PASSED';
end
$test$;
