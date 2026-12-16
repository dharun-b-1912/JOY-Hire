-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: CLOSED_VACANCY_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; va uuid; vb uuid; c uuid[] := '{}'; cid uuid; aid uuid; p uuid; e uuid; cs uuid; failed text[] := '{}';
  j date := (now() at time zone 'Asia/Kolkata')::date - 100;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (rb, 'B', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'x') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from) values (cl, 1, '2020-01-01');
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V1', cl, 'P', 'O', 1) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V2', cl, 'P', 'O', 1) returning id into vb;
  for i in 1..4 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999999' || i) returning id into cid;
    c := c || cid;
  end loop;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c[1], va, 'joining_pending') returning id into aid;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  p := public.submit_joining(aid, j, 360000, null);
  perform public.decide_joining(p, true, null);
  update public.vacancies set status = 'closed' where id in (va, vb);
  e := public.submit_exit(p, j + 44, 'left');
  perform public.decide_exit(e, true, null, null, null);
  select id into cs from public.replacement_cases where original_placement_id = p;
  set local role authenticated;
  perform public.assign_replacement(cs, rb);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.applications (candidate_id, vacancy_id) values (c[2], va);
  exception when insufficient_privilege then
    failed := failed || 'the assigned recruiter cannot add a candidate to a closed vacancy that owes a replacement'::text;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.applications (candidate_id, vacancy_id) values (c[3], vb);
    failed := failed || 'a candidate was added to a closed vacancy that owes nothing'::text;
  exception when insufficient_privilege then null;
  end;
  perform public.close_replacement(cs, 'dropped');
  begin
    insert into public.applications (candidate_id, vacancy_id) values (c[4], va);
    failed := failed || 'a candidate was added to a closed vacancy after its replacement case was closed'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  if cardinality(failed) > 0 then raise exception 'CLOSED_VACANCY_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'CLOSED_VACANCY_TESTS_PASSED';
end
$test$;
