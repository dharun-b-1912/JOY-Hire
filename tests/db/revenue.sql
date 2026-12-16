-- Revenue summary tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: REVENUE_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  cl uuid; va uuid; c uuid; a uuid;
  p uuid[] := '{}'; pid uuid; e uuid; ev uuid;
  j date := (now() at time zone 'Asia/Kolkata')::date - 120;
  r record; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'With terms') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'Operator', 9, ra) returning id into va;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  -- 1 stays live, 2 completes, 3 leaves early, 4 is never approved.
  for i in 1..4 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999992' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into a;
    pid := public.submit_joining(a, j, 360000, null);
    if i < 4 then perform public.decide_joining(pid, true, null); end if;
    p := p || pid;
  end loop;
  insert into storage.objects (bucket_id, name) values ('evidence', p[2] || '/letter');
  insert into public.placement_evidence (placement_id, path) values (p[2], p[2] || '/letter') returning id into ev;
  perform public.confirm_completion(p[2], ev, null);
  e := public.submit_exit(p[3], j + 44, 'left');
  perform public.decide_exit(e, true, null, null, null);

  set local role authenticated;
  select * into r from public.revenue_summary(null, null, cl);
  if (r.gross, r.under_guarantee, r.secured, r.reversed, r.net) is distinct from (89964.00, 29988.00, 29988.00, 29988.00, 59976.00) then
    failed := failed || ('totals are ' || r::text);
  end if;
  select * into r from public.revenue_summary(j + 1, null, cl);
  if r.gross <> 0 then failed := failed || ('from-date filter ignored: ' || r::text); end if;
  select * into r from public.revenue_summary(null, j - 1, cl);
  if r.gross <> 0 then failed := failed || ('to-date filter ignored: ' || r::text); end if;
  select * into r from public.revenue_summary(j, j, gen_random_uuid());
  if r.gross <> 0 then failed := failed || ('client filter ignored: ' || r::text); end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.revenue_summary(null, null, cl);
  if (r.gross, r.under_guarantee, r.secured, r.reversed, r.net) is distinct from (0, 0, 0, 0, 0) then
    failed := failed || ('recruiter sees ' || r::text);
  end if;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'REVENUE_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'REVENUE_TESTS_PASSED';
end
$test$;
