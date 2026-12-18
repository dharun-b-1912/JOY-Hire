-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: DEFAULTS_ACTIVITY_TESTS_PASSED
do $test$
declare
  sa constant uuid := '00000000-0000-4000-8000-0000000000e1';
  hr constant uuid := '00000000-0000-4000-8000-0000000000e2';
  ra constant uuid := '00000000-0000-4000-8000-0000000000e3';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  n int; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (sa, 'da1@test.invalid'), (hr, 'da2@test.invalid'), (ra, 'da3@test.invalid');
  insert into public.profiles (id, full_name, role) values (sa, 'Boss', 'super_admin'), (hr, 'Helen', 'hr_manager'), (ra, 'A', 'recruiter');

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.candidates (full_name, mobile) values ('Feed Person', '6999999601');
  update public.app_defaults set fee_percent = 1;
  select count(*) into n from public.app_defaults where fee_percent = 1;
  if n <> 0 then failed := failed || 'an HR manager changed the defaults'::text; end if;
  select count(*) into n from public.activity(today) a where a.label = 'Feed Person' and a.who = 'Helen' and a.table_name = 'candidates' and a.action = 'INSERT';
  if n <> 1 then failed := failed || 'the feed does not show who added whom'::text; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  select count(*) into n from public.app_defaults;
  if n <> 1 then failed := failed || 'a recruiter cannot read the defaults'::text; end if;
  begin
    perform * from public.activity(today);
    failed := failed || 'a recruiter read the activity feed'::text;
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  update public.app_defaults set fee_percent = 10, follow_up_days = '{1,30}';
  select count(*) into n from public.app_defaults where fee_percent = 10;
  if n <> 1 then failed := failed || 'the super admin could not change the defaults'::text; end if;
  begin
    update public.app_defaults set follow_up_days = '{0}';
    failed := failed || 'day 0 was accepted'::text;
  exception when check_violation then null;
  end;

  reset role;
  if cardinality(failed) > 0 then raise exception 'FAILED: %', array_to_string(failed, '; '); end if;
  raise exception 'DEFAULTS_ACTIVITY_TESTS_PASSED';
end
$test$;
