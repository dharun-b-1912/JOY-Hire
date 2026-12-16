-- Completion tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: COMPLETION_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  cl uuid; va uuid; c1 uuid; c2 uuid; a1 uuid; a2 uuid; p1 uuid; p2 uuid; e1 uuid; e2 uuid; eghost uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  n int; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'With terms') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'Operator', 5, ra) returning id into va;
  insert into public.candidates (code, full_name, mobile) values ('T-C1', 'One', '6999999911') returning id into c1;
  insert into public.candidates (code, full_name, mobile) values ('T-C2', 'Two', '6999999912') returning id into c2;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c1, va, 'joining_pending') returning id into a1;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c2, va, 'joining_pending') returning id into a2;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  p1 := public.submit_joining(a1, today - 120, 360000, null);
  p2 := public.submit_joining(a2, today - 89, 360000, null);  -- today is this one's last day
  perform public.decide_joining(p1, true, null);
  perform public.decide_joining(p2, true, null);
  reset role;

  insert into storage.objects (bucket_id, name) values ('evidence', p1 || '/letter'), ('evidence', p2 || '/letter');
  set local role authenticated;
  insert into public.placement_evidence (placement_id, path) values (p1, p1 || '/letter') returning id into e1;
  insert into public.placement_evidence (placement_id, path) values (p2, p2 || '/letter') returning id into e2;
  insert into public.placement_evidence (placement_id, path) values (p1, p1 || '/never-uploaded') returning id into eghost;
  begin
    insert into public.placement_evidence (placement_id, path) values (p1, p2 || '/letter2');
    failed := failed || 'evidence path from another placement''s folder was accepted'::text;
  exception when insufficient_privilege or check_violation then null;
  end;

  begin
    perform public.confirm_completion(p2, e2, null);
    failed := failed || 'completed on the last day, before it was over'::text;
  exception when others then
    if sqlerrm <> 'period not over' then failed := failed || ('last day raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.confirm_completion(p1, null, null);
    failed := failed || 'completed without evidence'::text;
  exception when others then
    if sqlerrm <> 'evidence required' then failed := failed || ('no evidence raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.confirm_completion(p1, e2, null);
    failed := failed || 'completed with another placement''s evidence'::text;
  exception when others then
    if sqlerrm <> 'evidence required' then failed := failed || ('foreign evidence raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.confirm_completion(p1, eghost, null);
    failed := failed || 'completed with evidence that has no file'::text;
  exception when others then
    if sqlerrm <> 'evidence required' then failed := failed || ('ghost evidence raised: ' || sqlerrm); end if;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.confirm_completion(p1, e1, null);
    failed := failed || 'recruiter confirmed completion'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.placement_evidence;
  if n <> 0 then failed := failed || 'recruiter can see evidence'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.confirm_completion(p1, e1, 'client emailed');
  if not exists (select 1 from public.placements where id = p1 and status = 'completed') then
    failed := failed || 'placement is not completed'::text;
  end if;
  begin
    perform public.confirm_completion(p1, e1, null);
    failed := failed || 'completed twice'::text;
  exception when others then
    if sqlerrm <> 'not live' then failed := failed || ('second confirmation raised: ' || sqlerrm); end if;
  end;
  select count(*) into n from public.ledger_entries where placement_id = p1 and kind = 'secured' and amount = 29988.00;
  if n <> 1 then failed := failed || ('expected one secured entry of 29988, got ' || n); end if;
  reset role;

  if cardinality(failed) > 0 then
    raise exception 'COMPLETION_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'COMPLETION_TESTS_PASSED';
end
$test$;
