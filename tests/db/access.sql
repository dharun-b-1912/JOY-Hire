-- Access-rule tests for Phase 0. Run the whole file as the database owner
-- (Supabase SQL editor or MCP execute_sql). It always ends by raising, so
-- nothing it does is kept. Success is the message: ACCESS_TESTS_PASSED
do $test$
declare
  a constant uuid := '00000000-0000-4000-8000-00000000000a';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
  u constant uuid := '00000000-0000-4000-8000-0000000000f1';
  c record;
  n int;
  r text;
  t text;
  failed text[] := '{}';
begin
  insert into public.clients (id, code, name) values (a, 'T-A', 'Test A'), (b, 'T-B', 'Test B');
  insert into auth.users (id, email) values (u, 'access-test@test.invalid');
  insert into public.profiles (id, full_name, role) values (u, 'Test', 'recruiter');

  -- Which of the two test clients each kind of user can see.
  for c in
    select * from (values
      ('client_hr',   'aal1', true,  a,          1),
      ('hr_manager',  'aal1', true,  null::uuid, 2),
      ('recruiter',   'aal1', true,  null,       2),
      ('super_admin', 'aal1', true,  null,       0),
      ('management',  'aal1', true,  null,       0),
      ('accounts',    'aal1', true,  null,       0),
      ('super_admin', 'aal2', true,  null,       2),
      ('management',  'aal2', true,  null,       2),
      ('accounts',    'aal2', true,  null,       2),
      ('hr_manager',  'aal1', false, null,       0),
      ('super_admin', 'aal2', false, null,       0)
    ) as v(role, aal, active, client, expected)
  loop
    update public.profiles set role = c.role::public.app_role, client_id = c.client, is_active = c.active where id = u;
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', c.aal)::text, true);
    set local role authenticated;
    select count(*) into n from public.clients where id in (a, b);
    if c.role = 'client_hr' and exists (select 1 from public.clients where id = b) then
      failed := failed || 'client_hr can see another client'::text;
    end if;
    reset role;
    if n <> c.expected then
      failed := failed || format('%s %s active=%s sees %s clients, expected %s', c.role, c.aal, c.active, n, c.expected);
    end if;
  end loop;

  -- Who may create a client.
  for c in
    select * from (values
      ('super_admin', null::uuid, true), ('hr_manager', null, true),
      ('management', null, false), ('recruiter', null, false),
      ('accounts', null, false), ('client_hr', a, false)
    ) as v(role, client, allowed)
  loop
    update public.profiles set role = c.role::public.app_role, client_id = c.client, is_active = true where id = u;
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    set local role authenticated;
    begin
      insert into public.clients (code, name) values ('T-NEW-' || c.role, 'x');
      r := 'allowed';
    exception when insufficient_privilege then
      r := 'denied';
    end;
    reset role;
    if (r = 'allowed') <> c.allowed then
      failed := failed || format('%s insert client was %s', c.role, r);
    end if;
  end loop;

  -- Nobody promotes themselves or moves themselves to another client.
  update public.profiles set role = 'recruiter', client_id = null where id = u;
  set local role authenticated;
  update public.profiles set role = 'super_admin' where id = u;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then failed := failed || 'recruiter promoted themselves'::text; end if;

  update public.profiles set role = 'client_hr', client_id = a where id = u;
  set local role authenticated;
  update public.profiles set client_id = b where id = u;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then failed := failed || 'client_hr moved themselves to another client'::text; end if;

  -- A privileged user without MFA can still read their own profile, and only that.
  update public.profiles set role = 'accounts', client_id = null where id = u;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles where id = u;
  if n <> 1 then failed := failed || 'own profile not readable at aal1'::text; end if;
  select count(*) into n from public.profiles where id <> u;
  if n <> 0 then failed := failed || 'other profiles readable at aal1'::text; end if;
  reset role;

  -- client_hr must have a client.
  begin
    update public.profiles set role = 'client_hr', client_id = null where id = u;
    failed := failed || 'client_hr without client_id was accepted'::text;
  exception when check_violation then null;
  end;

  -- Changes are audited with the person who made them.
  update public.profiles set role = 'hr_manager', client_id = null where id = u;
  set local role authenticated;
  insert into public.clients (code, name) values ('T-AUDIT', 'x');
  select count(*) into n from public.audit_log;
  if n <> 0 then failed := failed || 'hr_manager can read the audit log'::text; end if;
  reset role;
  if not exists (select 1 from public.audit_log where table_name = 'clients' and actor = u and new->>'code' = 'T-AUDIT') then
    failed := failed || 'client insert was not audited with its actor'::text;
  end if;

  -- The audit log cannot be altered, even by a Super Admin.
  update public.profiles set role = 'super_admin' where id = u;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  foreach t in array array['update public.audit_log set action = ''x''', 'delete from public.audit_log'] loop
    set local role authenticated;
    begin
      execute t;
      failed := failed || ('super_admin could run: ' || t);
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  -- Signed-out visitors get nothing.
  foreach t in array array['clients', 'profiles', 'audit_log'] loop
    set local role anon;
    begin
      execute 'select 1 from public.' || t;
      failed := failed || ('anon can read ' || t);
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  if cardinality(failed) > 0 then
    raise exception 'ACCESS_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'ACCESS_TESTS_PASSED';
end
$test$;
