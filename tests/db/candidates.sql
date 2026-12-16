-- Candidate access and duplicate tests. Run as the database owner. Always ends
-- by raising, so nothing is kept. Success is the message: CANDIDATE_TESTS_PASSED
do $test$
declare
  u constant uuid := '00000000-0000-4000-8000-0000000000f1';
  other constant uuid := '00000000-0000-4000-8000-0000000000f2';
  c uuid; cl uuid; n int; r text; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (u, 'u@test.invalid'), (other, 'o@test.invalid');
  insert into public.profiles (id, full_name, role) values (u, 'U', 'recruiter'), (other, 'O', 'recruiter');
  insert into public.clients (name) values ('One') returning id into cl;
  insert into public.candidates (full_name, mobile, recruiter_id) values ('Someone Else''s', '6000000001', other) returning id into c;

  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.candidates where id = c;
  if n <> 1 then failed := failed || 'recruiter cannot see a candidate registered by another recruiter'::text; end if;
  if not exists (select 1 from public.candidates where id = c and code ~ '^CAN-[0-9]{6,}$') then
    failed := failed || 'candidate code was not generated'::text;
  end if;
  begin
    insert into public.candidates (full_name, mobile) values ('Duplicate', '6000000001');
    failed := failed || 'the same mobile was registered twice'::text;
  exception when unique_violation then null;
  end;
  begin
    insert into public.candidates (full_name, mobile) values ('Unnormalised', '+91 60000 00002');
    failed := failed || 'an unnormalised mobile was stored'::text;
  exception when check_violation then null;
  end;
  reset role;

  foreach r in array array['accounts', 'client_hr'] loop
    update public.profiles set role = r::public.app_role, client_id = case when r = 'client_hr' then cl end where id = u;
    set local role authenticated;
    select count(*) into n from public.candidates;
    if n <> 0 then failed := failed || (r || ' can see candidates'); end if;
    reset role;
  end loop;

  update public.profiles set role = 'management', client_id = null where id = u;
  set local role authenticated;
  select count(*) into n from public.candidates where id = c;
  if n <> 1 then failed := failed || 'management cannot see candidates'::text; end if;
  update public.candidates set full_name = 'Changed' where id = c;
  get diagnostics n = row_count;
  if n <> 0 then failed := failed || 'management edited a candidate'::text; end if;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'CANDIDATE_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'CANDIDATE_TESTS_PASSED';
end
$test$;
