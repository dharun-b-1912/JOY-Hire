-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: PERFORMANCE_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; va uuid; vb uuid; c uuid; aid uuid; p uuid[] := '{}'; pid uuid; e uuid; ev uuid; r record; n int; failed text[] := '{}';
  j date := (now() at time zone 'Asia/Kolkata')::date - 120;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'x') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'O', 9, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V2', cl, 'P', 'O', 9, rb) returning id into vb;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  -- A: 1, 2 complete, 3 leaves early, 4 stays live. B: 5 stays live.
  for i in 1..5 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999998' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, case when i = 5 then vb else va end, 'joining_pending') returning id into aid;
    pid := public.submit_joining(aid, j, 360000, null);
    perform public.decide_joining(pid, true, null);
    p := p || pid;
  end loop;
  for i in 1..2 loop
    insert into storage.objects (bucket_id, name) values ('evidence', p[i] || '/letter');
    insert into public.placement_evidence (placement_id, path) values (p[i], p[i] || '/letter') returning id into ev;
    perform public.confirm_completion(p[i], ev, null);
  end loop;
  e := public.submit_exit(p[3], j + 44, 'left');
  perform public.decide_exit(e, true, null, null, null);

  set local role authenticated;
  select * into r from public.recruiter_performance(null, null) where recruiter_id = ra;
  if (r.joinings, r.live, r.completed, r.left_early, r.retention_percent) is distinct from (4, 1, 2, 1, 66.7) then
    failed := failed || ('recruiter A counts: ' || coalesce(r::text, 'no row'));
  end if;
  if (r.secured, r.reversed, r.net) is distinct from (59976.00, 29988.00, 89964.00) then
    failed := failed || ('recruiter A money: ' || coalesce(r::text, 'no row'));
  end if;
  select * into r from public.recruiter_performance(null, null) where recruiter_id = rb;
  if r.joinings is distinct from 1 or r.retention_percent is not null then
    failed := failed || ('recruiter B with only live placements: ' || coalesce(r::text, 'no row'));
  end if;
  select count(*) into n from public.recruiter_performance(j + 1, null) where recruiter_id in (ra, rb);
  if n <> 0 then failed := failed || 'date range ignored'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.recruiter_performance(null, null);
  if n <> 0 then failed := failed || 'a recruiter sees recruiter performance'::text; end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'PERFORMANCE_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'PERFORMANCE_TESTS_PASSED';
end
$test$;
