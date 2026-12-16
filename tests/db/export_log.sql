-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: EXPORT_LOG_TESTS_PASSED
do $test$
declare
  ad constant uuid := '00000000-0000-4000-8000-0000000000f4';
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  n int; t text; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ad, 'ad@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ad, 'Admin', 'super_admin');
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.export_log (report, params) values ('placements', '{}');
  select count(*) into n from public.export_log;
  if n <> 0 then failed := failed || 'HR can read the export log'::text; end if;
  foreach t in array array[
    format('insert into public.export_log (report, params, actor) values (''x'', ''{}'', %L)', ad),
    'update public.export_log set report = ''x''',
    'delete from public.export_log'
  ] loop
    begin
      execute t;
      failed := failed || ('allowed: ' || t);
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.export_log where actor = hr and report = 'placements';
  if n <> 1 then failed := failed || 'Super Admin cannot see who exported what'::text; end if;
  reset role;
  if cardinality(failed) > 0 then raise exception 'EXPORT_LOG_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'EXPORT_LOG_TESTS_PASSED';
end
$test$;
