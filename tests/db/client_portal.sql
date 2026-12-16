-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: CLIENT_PORTAL_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  cu constant uuid := '00000000-0000-4000-8000-0000000000f5';
  mine uuid; other uuid; br uuid; va uuid; vb uuid; c uuid; aid uuid; pid uuid; live_id uuid; r record; t record;
  n int; allowed int; failed text[] := '{}';
  st text[] := array['live', 'rejected', 'live'];
begin
  insert into public.clients (code, name) values ('T-P1', 'Mine') returning id into mine;
  insert into public.clients (code, name) values ('T-P2', 'Theirs') returning id into other;
  insert into public.client_branches (client_id, name) values (mine, 'Hosur plant') returning id into br;
  insert into public.client_branches (client_id, name) values (other, 'Secret plant');
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (cu, 'cu@test.invalid');
  insert into public.profiles (id, full_name, role, client_id) values (hr, 'HR', 'hr_manager', null), (cu, 'Client', 'client_hr', mine);
  insert into public.vacancies (code, client_id, branch_id, department, designation, headcount) values ('T-PV1', mine, br, 'Press shop', 'Operator', 9) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-PV2', other, 'Paint', 'Painter', 9) returning id into vb;
  for i in 1..3 loop
    insert into public.candidates (code, full_name, mobile) values ('T-PC' || i, 'P' || i, '699999994' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id) values (c, case when i = 3 then vb else va end) returning id into aid;
    insert into public.placements (application_id, candidate_id, client_id, vacancy_id, employee_name, employee_code, joining_date, end_date, retention_days, status, submitted_by)
    values (aid, c, case when i = 3 then other else mine end, case when i = 3 then vb else va end, 'P' || i, 'E' || i, current_date - 10, current_date + 79, 90, st[i], hr) returning id into pid;
    if i = 1 then live_id := pid; end if;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', cu, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.portal_placements();
  if n <> 1 then failed := failed || ('expected 1 placement, got ' || n); end if;
  select * into r from public.portal_placements();
  if (r.id, r.employee_name, r.employee_code, r.designation, r.department, r.branch, r.status) is distinct from (live_id, 'P1', 'E1', 'Operator', 'Press shop', 'Hosur plant', 'live') then
    failed := failed || ('wrong row: ' || r::text);
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(to_jsonb(r)) k)
     is distinct from array['branch', 'code', 'department', 'designation', 'employee_code', 'employee_name', 'end_date', 'id', 'joining_date', 'last_working_date', 'status'] then
    failed := failed || 'portal_placements returns columns beyond the agreed list'::text;
  end if;

  -- Every table and view in public, read directly with the client's own token.
  for t in select c2.relname from pg_class c2 where c2.relnamespace = 'public'::regnamespace and c2.relkind in ('r', 'v', 'm', 'p') loop
    begin
      execute format('select count(*) from public.%I', t.relname) into n;
    exception when insufficient_privilege then n := 0;
    end;
    allowed := case when t.relname in ('clients', 'client_branches', 'profiles') then 1 else 0 end;
    if n <> allowed then failed := failed || format('client_hr sees %s rows of %s', n, t.relname); end if;
  end loop;
  if exists (select 1 from public.clients where id = other) then failed := failed || 'client_hr sees another client'::text; end if;
  if exists (select 1 from public.client_branches where client_id = other) then failed := failed || 'client_hr sees another client''s branch'::text; end if;
  reset role;

  update public.clients set is_active = false where id = mine;
  set local role authenticated;
  select count(*) into n from public.portal_placements();
  if n <> 0 then failed := failed || 'inactive client still sees placements'::text; end if;
  if exists (select 1 from public.clients) or exists (select 1 from public.client_branches) then failed := failed || 'inactive client still sees company rows'::text; end if;
  reset role;

  update public.clients set is_active = true where id = mine;
  update public.profiles set is_active = false where id = cu;
  set local role authenticated;
  select count(*) into n from public.portal_placements();
  if n <> 0 then failed := failed || 'deactivated user still sees placements'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.portal_placements();
  if n <> 0 then failed := failed || 'staff get rows from portal_placements'::text; end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'CLIENT_PORTAL_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'CLIENT_PORTAL_TESTS_PASSED';
end
$test$;
