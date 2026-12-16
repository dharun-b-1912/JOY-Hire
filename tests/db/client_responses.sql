-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: CLIENT_RESPONSE_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cu constant uuid := '00000000-0000-4000-8000-0000000000f5';
  mine uuid; other uuid; va uuid; vb uuid; c uuid; aid uuid; pid uuid; p uuid[] := '{}'; rid uuid;
  n int; t record; before text; after text; failed text[] := '{}';
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into public.clients (code, name) values ('T-R1', 'Mine') returning id into mine;
  insert into public.clients (code, name) values ('T-R2', 'Theirs') returning id into other;
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid'), (cu, 'cu@test.invalid');
  insert into public.profiles (id, full_name, role, client_id) values (hr, 'HR', 'hr_manager', null), (ra, 'A', 'recruiter', null), (rb, 'B', 'recruiter', null), (cu, 'Client', 'client_hr', mine);
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-RV1', mine, 'P', 'O', 9) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-RV2', other, 'P', 'O', 9) returning id into vb;
  for i in 1..2 loop
    insert into public.candidates (code, full_name, mobile) values ('T-RC' || i, 'P' || i, '699999995' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id) values (c, case when i = 2 then vb else va end) returning id into aid;
    insert into public.placements (application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, joining_date, end_date, retention_days, status, submitted_by)
    values (aid, c, case when i = 2 then other else mine end, case when i = 2 then vb else va end, ra, 'P' || i, today - 100, today - 11, 90, 'live', hr) returning id into pid;
    p := p || pid;
  end loop;
  select concat_ws('/', (select string_agg(status || coalesce(last_working_date::text, ''), ',' order by id) from public.placements),
    (select count(*) from public.placement_exits), (select count(*) from public.replacement_cases), (select count(*) from public.ledger_entries)) into before;

  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated')::text, true);
  set local role authenticated;
  rid := public.submit_client_response(p[1], 'completed', today - 11, 'Worked all 90 days');
  perform public.submit_client_response(p[1], 'left', today - 2, null);
  perform public.submit_client_response(p[1], 'replacement_requested', null, 'Need another operator');
  select count(*) into n from public.portal_responses();
  if n <> 3 then failed := failed || ('client should see its 3 answers, got ' || n); end if;
  select count(*) into n from public.client_responses;
  if n <> 0 then failed := failed || 'client can read the table directly'::text; end if;

  for t in select * from (values
    ('another client''s placement', format('select public.submit_client_response(%L, ''still_working'', null, null)', p[2]), 'not found'),
    ('same answer twice', format('select public.submit_client_response(%L, ''completed'', %L, null)', p[1], today - 11), 'already sent'),
    ('left without a date', format('select public.submit_client_response(%L, ''left'', null, null)', p[1]), 'invalid answer'),
    ('future date', format('select public.submit_client_response(%L, ''joined'', %L, null)', p[1], today + 1), 'invalid answer'),
    ('made-up kind', format('select public.submit_client_response(%L, ''paid'', null, null)', p[1]), 'invalid answer'),
    ('client marks handled', format('select public.mark_client_response_handled(%L)', rid), 'not allowed'),
    ('direct insert', format('insert into public.client_responses (placement_id, kind, by) values (%L, ''joined'', %L)', p[1], cu), 'permission denied')
  ) x (name, sql, expected) loop
    begin
      execute t.sql;
      failed := failed || ('allowed: ' || t.name);
    exception when others then
      if sqlerrm not like '%' || t.expected || '%' then failed := failed || (t.name || ': ' || sqlerrm); end if;
    end;
  end loop;
  reset role;

  select concat_ws('/', (select string_agg(status || coalesce(last_working_date::text, ''), ',' order by id) from public.placements),
    (select count(*) from public.placement_exits), (select count(*) from public.replacement_cases), (select count(*) from public.ledger_entries)) into after;
  if before is distinct from after then failed := failed || 'an answer changed a placement, exit, case or ledger row'::text; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.client_responses;
  if n <> 0 then failed := failed || 'a recruiter sees answers on someone else''s placement'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.client_responses;
  if n <> 3 then failed := failed || 'the recruiter does not see answers on their own placement'::text; end if;
  begin
    perform public.mark_client_response_handled(rid);
    failed := failed || 'a recruiter marked an answer handled'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.mark_client_response_handled(rid);
  select count(*) into n from public.client_responses where id = rid and handled_by = hr and handled_at is not null;
  if n <> 1 then failed := failed || 'HR could not mark an answer handled'::text; end if;
  begin
    perform public.submit_client_response(p[1], 'joined', today, null);
    failed := failed || 'staff answered as a client'::text;
  exception when others then null;
  end;
  reset role;

  if cardinality(failed) > 0 then raise exception 'CLIENT_RESPONSE_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'CLIENT_RESPONSE_TESTS_PASSED';
end
$test$;
