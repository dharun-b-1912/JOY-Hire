-- Clients and terms tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: CLIENT_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  rec constant uuid := '00000000-0000-4000-8000-0000000000f2';
  mg constant uuid := '00000000-0000-4000-8000-0000000000f3';
  c uuid; br uuid; n int; r record; failed text[] := '{}';
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (rec, 'rec@test.invalid'), (mg, 'mg@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (rec, 'Rec', 'recruiter'), (mg, 'Mg', 'management');

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.clients (name) values ('Test Co') returning id into c;
  if not exists (select 1 from public.clients where id = c and code ~ '^CLI-[0-9]{4,}$') then
    failed := failed || 'client code was not generated'::text;
  end if;
  insert into public.client_branches (client_id, name) values (c, 'Hosur') returning id into br;
  perform public.create_agreement(c,
    jsonb_build_object('effective_from', today - 10, 'fee_percent', 8.33, 'retention_days', 90),
    jsonb_build_array(
      jsonb_build_object('scope', 'department', 'match', 'HR', 'retention_days', 60),
      jsonb_build_object('scope', 'branch', 'match', br, 'retention_days', 75, 'fee_percent', 9),
      jsonb_build_object('scope', 'job_category', 'match', 'Skilled', 'retention_days', 120, 'fee_percent', 12)));

  select * into r from public.resolve_terms(c, today, 'HR', null, null);
  if (r.fee_percent, r.retention_days) is distinct from (8.33, 60) then failed := failed || format('HR resolved to %s/%s', r.fee_percent, r.retention_days); end if;
  select * into r from public.resolve_terms(c, today, 'Production', null, null);
  if (r.fee_percent, r.retention_days) is distinct from (8.33, 90) then failed := failed || format('Production resolved to %s/%s', r.fee_percent, r.retention_days); end if;
  select * into r from public.resolve_terms(c, today, 'HR', br, 'Skilled');
  if (r.fee_percent, r.retention_days) is distinct from (9, 60) then failed := failed || format('dept>branch>category resolved to %s/%s', r.fee_percent, r.retention_days); end if;
  select * into r from public.resolve_terms(c, today, 'Other', null, 'skilled');
  if (r.fee_percent, r.retention_days) is distinct from (12, 120) then failed := failed || format('category resolved to %s/%s', r.fee_percent, r.retention_days); end if;

  perform public.create_agreement(c,
    jsonb_build_object('effective_from', today + 1, 'fee_percent', 10, 'retention_days', 90), '[]');
  select * into r from public.resolve_terms(c, today, 'Production', null, null);
  if (r.version, r.fee_percent) is distinct from (1, 8.33) then failed := failed || 'future terms changed today''s result'::text; end if;
  select * into r from public.resolve_terms(c, today + 1, 'Production', null, null);
  if (r.version, r.fee_percent) is distinct from (2, 10) then failed := failed || 'v2 not used from its effective date'::text; end if;
  if not exists (select 1 from public.client_agreements where client_id = c and version = 1 and fee_percent = 8.33) then
    failed := failed || 'v1 row is not readable unchanged'::text;
  end if;
  begin
    update public.client_agreements set fee_percent = 1 where client_id = c;
    failed := failed || 'an agreement row was updatable'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Terms saved earlier are closed: no exception can be slipped into them later.
  update public.client_agreements set created_at = now() - interval '1 hour' where client_id = c and version = 1;
  set local role authenticated;
  begin
    insert into public.agreement_overrides (agreement_id, scope, match, fee_percent)
    select id, 'department', 'Production', 12 from public.client_agreements where client_id = c and version = 1;
    failed := failed || 'an exception was added to already-saved terms'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rec, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.client_agreements;
  if n <> 0 then failed := failed || 'recruiter can read agreements'::text; end if;
  select count(*) into n from public.agreement_overrides;
  if n <> 0 then failed := failed || 'recruiter can read overrides'::text; end if;
  select count(*) into n from public.client_branches where id = br;
  if n <> 1 then failed := failed || 'recruiter cannot read branches'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', mg, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.client_agreements where client_id = c;
  if n <> 2 then failed := failed || 'management cannot read agreements'::text; end if;
  begin
    perform public.create_agreement(c, jsonb_build_object('effective_from', today, 'fee_percent', 1, 'retention_days', 1), '[]');
    failed := failed || 'management created terms'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  update public.profiles set role = 'client_hr', client_id = c where id = mg;
  set local role authenticated;
  select count(*) into n from public.client_agreements;
  if n <> 0 then failed := failed || 'client_hr can read agreements'::text; end if;
  select count(*) into n from public.client_contacts;
  if n <> 0 then failed := failed || 'client_hr can read contacts'::text; end if;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'CLIENT_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'CLIENT_TESTS_PASSED';
end
$test$;
