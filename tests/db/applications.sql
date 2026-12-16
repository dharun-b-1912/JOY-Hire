-- Pipeline tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: APPLICATION_TESTS_PASSED
do $test$
declare
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; c uuid; c2 uuid; va uuid; vb uuid; a uuid; a2 uuid; ab uuid; n int; i int; failed text[] := '{}';
  path text[] := array['registered','screening_pending','shortlisted','interview_scheduled','interview_completed','selected'];
begin
  insert into auth.users (id, email) values (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter');
  insert into public.clients (name) values ('One') returning id into cl;
  insert into public.vacancies (client_id, department, designation, headcount, recruiter_id) values (cl, 'P', 'Operator', 3, ra) returning id into va;
  insert into public.vacancies (client_id, department, designation, headcount, recruiter_id) values (cl, 'P', 'Helper', 1, rb) returning id into vb;
  insert into public.candidates (full_name, mobile) values ('One', '6999999901') returning id into c;
  insert into public.candidates (full_name, mobile) values ('Two', '6999999902') returning id into c2;
  insert into public.applications (candidate_id, vacancy_id) values (c, vb) returning id into ab;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.applications (candidate_id, vacancy_id) values (c, va) returning id into a;
  insert into public.applications (candidate_id, vacancy_id) values (c2, va) returning id into a2;
  begin
    insert into public.applications (candidate_id, vacancy_id) values (c2, vb);
    failed := failed || 'recruiter added a candidate to someone else''s vacancy'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.move_application(a, 'registered', 'selected', null);
    failed := failed || 'registered jumped straight to selected'::text;
  exception when check_violation then null;
  end;
  for i in 1..5 loop
    perform public.move_application(a, path[i], path[i + 1], null);
  end loop;
  select count(*) into n from public.application_events where application_id = a and actor = ra;
  if n <> 5 then failed := failed || ('expected 5 events by the recruiter, got ' || n); end if;
  begin
    perform public.move_application(a, 'shortlisted', 'interview_scheduled', null);
    failed := failed || 'a stale move was accepted'::text;
  exception when others then
    if sqlerrm <> 'stale' then failed := failed || ('stale move raised: ' || sqlerrm); end if;
  end;
  select count(*) into n from public.application_events where application_id = a;
  if n <> 5 then failed := failed || 'a stale move added an event'::text; end if;
  begin
    perform public.move_application(a2, 'registered', 'rejected', '  ');
    failed := failed || 'rejected without remarks'::text;
  exception when check_violation then null;
  end;
  perform public.move_application(a2, 'registered', 'rejected', 'not suitable');
  begin
    perform public.move_application(a2, 'rejected', 'no_show', 'again');
    failed := failed || 'moved out of a closed outcome'::text;
  exception when check_violation then null;
  end;
  begin
    update public.applications set stage = 'joining_pending' where id = a;
    failed := failed || 'stage was updated directly'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.applications where id = ab;
  if n <> 0 then failed := failed || 'recruiter can read someone else''s application'::text; end if;
  begin
    perform public.move_application(ab, 'registered', 'screening_pending', null);
    failed := failed || 'recruiter moved someone else''s application'::text;
  exception when insufficient_privilege then null;
  end;
  insert into public.interviews (application_id, at, mode) values (a, now(), 'in_person');
  begin
    insert into public.interviews (application_id, at, mode) values (ab, now(), 'in_person');
    failed := failed || 'recruiter scheduled an interview on someone else''s application'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  update public.profiles set role = 'accounts' where id = ra;
  set local role authenticated;
  select count(*) into n from public.applications;
  if n <> 0 then failed := failed || 'accounts can read applications'::text; end if;
  reset role;

  update public.profiles set role = 'management' where id = ra;
  set local role authenticated;
  select count(*) into n from public.applications where id in (a, ab);
  if n <> 2 then failed := failed || 'management cannot read applications'::text; end if;
  begin
    perform public.move_application(ab, 'registered', 'screening_pending', null);
    failed := failed || 'management moved an application'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'APPLICATION_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'APPLICATION_TESTS_PASSED';
end
$test$;
