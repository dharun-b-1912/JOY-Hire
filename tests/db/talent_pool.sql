-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: TALENT_POOL_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000e1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000e2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000e3';
  ac constant uuid := '00000000-0000-4000-8000-0000000000e4';
  mg constant uuid := '00000000-0000-4000-8000-0000000000e5';
  cl uuid; va uuid; vb uuid; vx uuid; c uuid[] := '{}'; id_ uuid; aid uuid; n int; got text; t record; failed text[] := '{}';
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into public.clients (code, name) values ('T-TP', 'Secret Motors') returning id into cl;
  insert into auth.users (id, email) values (hr, 'tp1@test.invalid'), (ra, 'tp2@test.invalid'), (rb, 'tp3@test.invalid'), (ac, 'tp4@test.invalid'), (mg, 'tp5@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter'), (ac, 'Acc', 'accounts'), (mg, 'M', 'management');
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-TPV1', cl, 'P', 'O', 9, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-TPV2', cl, 'P', 'O', 9, rb) returning id into vb;
  insert into public.vacancies (code, client_id, department, designation, headcount, status) values ('T-TPV3', cl, 'P', 'O', 9, 'cancelled') returning id into vx;
  for i in 1..10 loop
    insert into public.candidates (code, full_name, mobile) values ('T-TPC' || i, 'TP' || i, '6999999' || (800 + i)) returning id into id_;
    c := c || id_;
  end loop;
  -- 1 never put forward; 2 rejected; 3 shortlisted; 4 selected; 5 selected on a cancelled vacancy
  insert into public.applications (candidate_id, vacancy_id, stage) values
    (c[2], va, 'rejected'), (c[3], va, 'shortlisted'), (c[4], va, 'selected'), (c[5], vx, 'selected');
  -- 6 working; 7 joining waits for approval; 8 left early; 9 completed and still there; 10 completed, then left
  for t in select * from (values (6, 'live', null::date), (7, 'pending_approval', null), (8, 'left_early', today - 5), (9, 'completed', null), (10, 'completed', today - 3)) x (i, status, lwd) loop
    insert into public.applications (candidate_id, vacancy_id, stage) values (c[t.i], va, 'joining_pending') returning id into aid;
    insert into public.placements (application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, joining_date, end_date, retention_days, status, last_working_date, submitted_by)
    values (aid, c[t.i], cl, va, ra, 'TP', today - 100, today - 11, 90, t.status, t.lwd, hr);
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select string_agg(replace(code, 'T-TPC', '') || ':' || pool_group, ',' order by replace(code, 'T-TPC', '')::int) into got
    from public.talent_pool() where code like 'T-TPC%';
  if got is distinct from '1:never,2:not_selected,3:in_process,5:not_selected,8:left,10:left' then failed := failed || ('pool is ' || coalesce(got, 'empty')); end if;
  select client into got from public.talent_pool() where id = c[8];
  if got is distinct from 'Secret Motors' then failed := failed || 'HR does not see the client name'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select client into got from public.talent_pool() where id = c[8];
  if got is distinct from 'Secret Motors' then failed := failed || 'recruiter does not see the client of their own placement'::text; end if;
  select count(*) into n from public.talent_pool(va) where id in (c[2], c[3], c[8], c[10]);
  if n <> 0 then failed := failed || 'people already on the vacancy are suggested for it'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.talent_pool() where id in (c[4], c[6], c[7], c[9]);
  if n <> 0 then failed := failed || 'another recruiter sees people who are not free'::text; end if;
  select count(*) into n from public.talent_pool() where id in (c[2], c[3], c[8], c[10]) and client is not null;
  if n <> 0 then failed := failed || 'another recruiter sees the client name'::text; end if;
  select count(*) into n from public.talent_pool(vb) where id = c[8];
  if n <> 1 then failed := failed || 'a free person is missing from a fresh vacancy'::text; end if;
  begin
    perform * from public.talent_pool(va);
    failed := failed || 'a recruiter asked about someone else''s vacancy'::text;
  exception when insufficient_privilege then null;
  end;

  perform public.hold_candidate(c[8], 'Absconded');
  select count(*) into n from public.talent_pool() where id = c[8];
  if n <> 0 then failed := failed || 'a held person is still suggested'::text; end if;
  select hold_reason into got from public.talent_pool(null, true) where id = c[8];
  if got is distinct from 'Absconded' then failed := failed || 'the held list does not show the reason'::text; end if;
  begin
    perform public.release_candidate(c[8]);
    failed := failed || 'a recruiter undid a hold'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.hold_candidate(c[1], '   ');
    failed := failed || 'a hold without a reason was accepted'::text;
  exception when check_violation then null;
  end;
  begin
    delete from public.candidate_holds where candidate_id = c[8];
    failed := failed || 'a recruiter deleted a hold directly'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', mg, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.hold_candidate(c[1], 'x');
    failed := failed || 'management set a hold'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.release_candidate(c[8]);
  select count(*) into n from public.talent_pool() where id = c[8];
  if n <> 1 then failed := failed || 'HR could not undo a hold'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ac, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.talent_pool();
    failed := failed || 'accounts read the talent pool'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  if cardinality(failed) > 0 then raise exception 'TALENT_POOL_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'TALENT_POOL_TESTS_PASSED';
end
$test$;
