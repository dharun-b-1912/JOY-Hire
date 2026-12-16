-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: DASHBOARD_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; other uuid; va uuid; vb uuid; c uuid; aid uuid; pid uuid; p uuid[] := '{}'; r record; failed text[] := '{}';
  st text[] := array['pending_approval', 'live', 'live', 'completed', 'left_early', 'left_early'];
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter');
  insert into public.clients (code, name) values ('T-D1', 'x') returning id into cl;
  insert into public.clients (code, name) values ('T-D2', 'y') returning id into other;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'O', 9, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id, status) values ('T-V2', cl, 'P', 'O', 9, rb, 'closed') returning id into vb;
  for i in 1..6 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999993' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id) values (c, case when i = 3 then vb else va end) returning id into aid;
    insert into public.placements (application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, joining_date, end_date, retention_days, status, submitted_by)
    values (aid, c, cl, case when i = 3 then vb else va end, case when i = 3 then rb else ra end, 'P' || i, today - 10 * i, today - 10 * i + 89, 90, st[i], hr) returning id into pid;
    p := p || pid;
  end loop;
  insert into public.replacement_cases (original_placement_id, vacancy_id, client_id, policy, retention_days, deadline)
  values (p[5], va, cl, 'C', 90, today - 1), (p[6], va, cl, 'C', 90, today);

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.dashboard_summary(null, null, cl);
  if (r.pending, r.live, r.completed, r.left_early, r.open_vacancies, r.open_replacements, r.overdue_replacements) is distinct from (1, 2, 1, 2, 1, 2, 1) then
    failed := failed || ('HR counts: ' || r::text);
  end if;
  select * into r from public.dashboard_summary(today - 25, null, cl);
  if (r.pending, r.live, r.completed, r.left_early) is distinct from (1, 1, 0, 0) then failed := failed || ('from filter: ' || r::text); end if;
  select * into r from public.dashboard_summary(null, today - 55, cl);
  if (r.pending, r.live, r.completed, r.left_early) is distinct from (0, 0, 0, 1) then failed := failed || ('to filter: ' || r::text); end if;
  select * into r from public.dashboard_summary(null, null, other);
  if (r.live, r.open_vacancies, r.open_replacements) is distinct from (0, 0, 0) then failed := failed || ('client filter: ' || r::text); end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.dashboard_summary(null, null, cl);
  if (r.pending, r.live, r.completed, r.left_early, r.open_vacancies, r.open_replacements) is distinct from (0, 1, 0, 0, 0, 0) then
    failed := failed || ('recruiter counts: ' || r::text);
  end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'DASHBOARD_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'DASHBOARD_TESTS_PASSED';
end
$test$;
