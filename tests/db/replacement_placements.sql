-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: REPLACEMENT_PLACEMENT_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ad constant uuid := '00000000-0000-4000-8000-0000000000f4';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  cl uuid; va uuid; c uuid; a uuid[] := '{}'; aid uuid; p0 uuid; r1 uuid; r2 uuid; rx uuid; e uuid; ev uuid; cs uuid;
  j date := (now() at time zone 'Asia/Kolkata')::date - 200;
  n int; pol text; expected date; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ad, 'ad@test.invalid'), (rb, 'rb@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ad, 'Admin', 'super_admin'), (rb, 'B', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'x') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from) values (cl, 1, '2020-01-01');
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V1', cl, 'P', 'O', 1) returning id into va;
  for i in 1..5 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999995' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into aid;
    a := a || aid;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  p0 := public.submit_joining(a[1], j, 360000, null);
  perform public.decide_joining(p0, true, null);
  e := public.submit_exit(p0, j + 44, 'left on day 45');
  perform public.decide_exit(e, true, null, null, null);
  select id into cs from public.replacement_cases where original_placement_id = p0;

  set local role authenticated;
  rx := public.submit_joining(a[5], j + 50, 360000, null);
  begin
    perform public.decide_joining(rx, true, null);
    failed := failed || 'an ordinary hire was approved into a seat owed to a replacement'::text;
  exception when others then
    if sqlerrm <> 'replacement open' then failed := failed || ('owed seat raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.submit_replacement_joining(cs, a[2], j + 44, null);
    failed := failed || 'a replacement joined on the previous person''s last working day'::text;
  exception when others then
    if sqlerrm <> 'joining before seat was free' then failed := failed || ('overlap raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.submit_replacement_joining(cs, a[2], j + 75, null);
    failed := failed || 'a replacement joined after the deadline'::text;
  exception when others then
    if sqlerrm <> 'joining after deadline' then failed := failed || ('deadline raised: ' || sqlerrm); end if;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', rb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.submit_replacement_joining(cs, a[2], j + 50, null);
    failed := failed || 'an unassigned recruiter recorded a replacement'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  foreach pol in array array['A', 'B', 'C'] loop
    update public.replacement_cases set policy = pol where id = cs;
    perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
    begin
      r1 := public.submit_replacement_joining(cs, a[2], j + 50, null);
      perform public.decide_joining(r1, true, null);
      expected := case pol when 'A' then j + 89 when 'B' then j + 139 else j + 94 end;
      if not exists (select 1 from public.placements where id = r1 and status = 'live' and attempt = 1 and end_date = expected) then
        failed := failed || ('policy ' || pol || ' end date is not ' || expected || ': ' || coalesce((select end_date::text from public.placements where id = r1), 'none'));
      end if;
      raise exception 'undo';
    exception when others then
      if sqlerrm <> 'undo' then failed := failed || ('policy ' || pol || ' raised: ' || sqlerrm); end if;
    end;
  end loop;
  update public.replacement_cases set policy = 'A', deadline = j + 150 where id = cs;
  begin
    perform public.submit_replacement_joining(cs, a[2], j + 90, null);
    failed := failed || 'policy A accepted a joining after the original end date'::text;
  exception when others then
    if sqlerrm <> 'joining after original end' then failed := failed || ('policy A late raised: ' || sqlerrm); end if;
  end;
  update public.replacement_cases set policy = 'C', deadline = j + 74 where id = cs;

  set local role authenticated;
  r1 := public.submit_replacement_joining(cs, a[2], j + 50, null);
  r2 := public.submit_replacement_joining(cs, a[3], j + 52, null);
  perform public.decide_joining(r1, true, null);
  if not exists (select 1 from public.replacement_cases where id = cs and status = 'joined') then
    failed := failed || 'approving a replacement did not mark the case joined'::text;
  end if;
  begin
    perform public.decide_joining(r2, true, null);
    failed := failed || 'two replacements were approved for one case'::text;
  exception when others then
    if sqlerrm not in ('case not open', 'vacancy full') then failed := failed || ('second replacement raised: ' || sqlerrm); end if;
  end;
  perform public.decide_joining(r2, false, 'first one joined');

  e := public.submit_exit(r1, j + 60, 'replacement 1 left');
  perform public.decide_exit(e, true, null, null, null);
  if not exists (select 1 from public.replacement_cases where id = cs and status = 'open' and deadline = j + 74) then
    failed := failed || 'the case did not reopen with the same deadline'::text;
  end if;

  r2 := public.submit_replacement_joining(cs, a[4], j + 70, null);
  perform public.decide_joining(r2, true, null);
  if not exists (select 1 from public.placements where id = r2 and attempt = 2 and end_date = j + 70 + (90 - 45 - 11) - 1) then
    failed := failed || 'attempt 2 does not owe the 34 days that are left'::text;
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.correct_placement(r2, j + 71, 1, 'x');
    failed := failed || 'a replacement attempt was corrected'::text;
  exception when others then
    if sqlerrm <> 'replacement attempt' then failed := failed || ('attempt correction raised: ' || sqlerrm); end if;
  end;
  insert into public.placement_evidence (placement_id, path) values (r2, r2 || '/letter') returning id into ev;
  reset role;
  insert into storage.objects (bucket_id, name) values ('evidence', r2 || '/letter');
  set local role authenticated;
  perform public.confirm_completion(r2, ev, null);
  if not exists (select 1 from public.replacement_cases where id = cs and status = 'completed') then
    failed := failed || 'completing the replacement did not complete the case'::text;
  end if;
  reset role;

  select count(*) into n from public.ledger_entries l join public.placements p on p.id = l.placement_id where p.vacancy_id = va;
  if n <> 2 then failed := failed || ('the chain should have one fee and one reversal, has ' || n || ' entries'); end if;
  select count(*) into n from public.ledger_entries where placement_id in (r1, r2);
  if n <> 0 then failed := failed || 'a replacement placement posted money'::text; end if;

  if cardinality(failed) > 0 then raise exception 'REPLACEMENT_PLACEMENT_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'REPLACEMENT_PLACEMENT_TESTS_PASSED';
end
$test$;
