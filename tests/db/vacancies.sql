-- Vacancy access tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: VACANCY_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  c1 uuid; c2 uuid; br2 uuid; va uuid; vb uuid; n int; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter');
  insert into public.clients (name) values ('One') returning id into c1;
  insert into public.clients (name) values ('Two') returning id into c2;
  insert into public.client_branches (client_id, name) values (c2, 'Elsewhere') returning id into br2;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles where id in (ra, rb);
  if n <> 2 then failed := failed || 'hr_manager cannot list recruiters'::text; end if;
  insert into public.vacancies (client_id, department, designation, headcount, recruiter_id) values (c1, 'Production', 'Operator', 3, ra) returning id into va;
  insert into public.vacancies (client_id, department, designation, headcount, recruiter_id) values (c1, 'HR', 'Executive', 1, rb) returning id into vb;
  if not exists (select 1 from public.vacancies where id = va and code ~ '^VAC-[0-9]{4,}$') then
    failed := failed || 'vacancy code was not generated'::text;
  end if;
  begin
    insert into public.vacancies (client_id, branch_id, department, designation, headcount) values (c1, br2, 'X', 'Y', 1);
    failed := failed || 'a branch of another client was accepted'::text;
  exception when foreign_key_violation then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.vacancies where id = va;
  if n <> 1 then failed := failed || 'recruiter cannot see their own vacancy'::text; end if;
  select count(*) into n from public.vacancies where id = vb;
  if n <> 0 then failed := failed || 'recruiter can see someone else''s vacancy'::text; end if;
  update public.vacancies set recruiter_id = ra where id in (va, vb);
  get diagnostics n = row_count;
  if n <> 0 then failed := failed || 'recruiter could reassign a vacancy'::text; end if;
  begin
    insert into public.vacancies (client_id, department, designation, headcount) values (c1, 'X', 'Y', 1);
    failed := failed || 'recruiter could create a vacancy'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.profiles where id = rb;
  if n <> 0 then failed := failed || 'recruiter can read another profile'::text; end if;
  reset role;

  update public.profiles set role = 'client_hr', client_id = c1 where id = rb;
  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.vacancies;
  if n <> 0 then failed := failed || 'client_hr can see vacancies'::text; end if;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'VACANCY_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'VACANCY_TESTS_PASSED';
end
$test$;
