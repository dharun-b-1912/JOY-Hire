-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: ERASE_PERSON_TESTS_PASSED
do $test$
declare
  sa constant uuid := '00000000-0000-4000-8000-0000000000d1';
  hr constant uuid := '00000000-0000-4000-8000-0000000000d2';
  cl uuid; va uuid; c uuid; code text; a uuid; p uuid; l uuid; only_lead uuid; n int; failed text[] := '{}';
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into auth.users (id, email) values (sa, 'er1@test.invalid'), (hr, 'er2@test.invalid');
  insert into public.profiles (id, full_name, role) values (sa, 'Boss', 'super_admin'), (hr, 'HR', 'hr_manager');
  insert into public.clients (code, name) values ('ZZ-ER', 'ZZ Erase') returning id into cl;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('ZZ-ERV', cl, 'D', 'Op', 1) returning id into va;
  insert into public.candidates as x (full_name, mobile, email, skills) values ('Secret Name', '6999999401', 's@test.invalid', '{CNC}') returning x.id, x.code into c, code;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into a;
  insert into public.placements (application_id, candidate_id, client_id, vacancy_id, employee_name, joining_date, end_date, retention_days, status, submitted_by)
  values (a, c, cl, va, 'Secret Name', today - 100, today - 11, 90, 'live', sa) returning id into p;
  insert into public.ledger_entries (placement_id, kind, amount, actor) values (p, 'fee', 1000, sa);
  insert into public.follow_ups (placement_id, day, channel, outcome, risk, remarks, actor) values (p, 1, 'call', 'working', 'low', 'Secret Name said ok', sa);
  insert into public.call_leads (full_name, mobile) values ('Secret Name', '6999999401') returning id into l;
  insert into public.calls (lead_id, recruiter_id, remarks) values (l, sa, 'Secret note');
  insert into public.call_leads (full_name, mobile) values ('Queue Only', '6999999402') returning id into only_lead;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.erase_person(c, code);
    failed := failed || 'an HR manager deleted a person'::text;
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    perform public.erase_person(c, code);
    failed := failed || 'someone under guarantee was deleted'::text;
  exception when object_not_in_prerequisite_state then null;
  end;
  reset role;
  update public.placements set status = 'completed' where id = p;
  set local role authenticated;
  begin
    perform public.erase_person(c, 'wrong');
    failed := failed || 'deleted without the right code'::text;
  exception when invalid_parameter_value then null;
  end;
  perform public.erase_person(c, lower(code));
  perform public.erase_lead(only_lead, '69999 99402');
  reset role;

  select count(*) into n from public.candidates where id = c and full_name = 'Deleted person' and mobile is null and email is null and skills = '{}' and erased_at is not null;
  if n <> 1 then failed := failed || 'the candidate still has details'::text; end if;
  select count(*) into n from public.placements where id = p and employee_name = 'Deleted person';
  if n <> 1 then failed := failed || 'the placement still has the name'::text; end if;
  select count(*) into n from public.ledger_entries where placement_id = p;
  if n <> 1 then failed := failed || 'money records were lost'::text; end if;
  select count(*) into n from public.follow_ups where placement_id = p and remarks is null;
  if n <> 1 then failed := failed || 'follow-up notes remain'::text; end if;
  select count(*) into n from public.call_leads where id in (l, only_lead);
  if n <> 0 then failed := failed || 'call queue entries remain'::text; end if;
  select count(*) into n from public.audit_log where concat(old::text, new::text) ~ 'Secret|6999999401|6999999402|Queue Only|s@test';
  if n <> 0 then failed := failed || ('the audit log still has details in ' || n || ' rows'); end if;
  select count(*) into n from public.audit_log where row_id = c::text;
  if n < 2 then failed := failed || 'the audit trail itself was lost'::text; end if;

  if cardinality(failed) > 0 then raise exception 'FAILED: %', array_to_string(failed, '; '); end if;
  raise exception 'ERASE_PERSON_TESTS_PASSED';
end
$test$;
