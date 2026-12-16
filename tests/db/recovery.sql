-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: RECOVERY_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  cl uuid; va uuid; c uuid; a uuid[] := '{}'; aid uuid; p0 uuid; p1 uuid; r1 uuid; e uuid; ev uuid; cs uuid; cs2 uuid;
  j date := (now() at time zone 'Asia/Kolkata')::date - 200;
  n int; r record; st text; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter');
  insert into public.clients (code, name) values ('T-P1', 'x') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'O', 9, ra) returning id into va;
  for i in 1..3 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999996' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into aid;
    a := a || aid;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  p0 := public.submit_joining(a[1], j, 360000, null);
  p1 := public.submit_joining(a[2], j, 360000, null);
  perform public.decide_joining(p0, true, null);
  perform public.decide_joining(p1, true, null);
  e := public.submit_exit(p0, j + 44, 'left');
  perform public.decide_exit(e, true, null, null, null);
  e := public.submit_exit(p1, j + 20, 'left');
  perform public.decide_exit(e, true, null, null, null);
  select id into cs from public.replacement_cases where original_placement_id = p0;
  select id into cs2 from public.replacement_cases where original_placement_id = p1;
  set local role authenticated;
  perform public.close_replacement(cs2, 'no one found');

  foreach st in array array['open', 'not_filled'] loop
    begin
      perform public.approve_recovery(case st when 'open' then cs else cs2 end, null);
      failed := failed || ('recovered while the case was ' || st);
    exception when others then
      if sqlerrm <> 'replacement not completed' then failed := failed || (st || ' raised: ' || sqlerrm); end if;
    end;
  end loop;
  r1 := public.submit_replacement_joining(cs, a[3], j + 50, null);
  perform public.decide_joining(r1, true, null);
  begin
    perform public.approve_recovery(cs, null);
    failed := failed || 'recovered while the replacement was still under guarantee'::text;
  exception when others then
    if sqlerrm <> 'replacement not completed' then failed := failed || ('joined raised: ' || sqlerrm); end if;
  end;
  insert into public.placement_evidence (placement_id, path) values (r1, r1 || '/letter') returning id into ev;
  reset role;
  insert into storage.objects (bucket_id, name) values ('evidence', r1 || '/letter');
  set local role authenticated;
  perform public.confirm_completion(r1, ev, null);
  select * into r from public.revenue_summary(null, null, cl);
  if (r.recovered, r.net) is distinct from (0, 0) then failed := failed || ('completion alone moved money: ' || r::text); end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.approve_recovery(cs, null);
    failed := failed || 'a recruiter approved a recovery'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.approve_recovery(cs, 'client confirmed');
  select * into r from public.revenue_summary(null, null, cl);
  if (r.gross, r.reversed, r.recovered, r.net) is distinct from (59976.00, 59976.00, 29988.00, 29988.00) then failed := failed || ('after recovery: ' || r::text); end if;
  begin
    perform public.approve_recovery(cs, null);
    failed := failed || 'recovered twice'::text;
  exception when others then
    if sqlerrm <> 'already decided' then failed := failed || ('second recovery raised: ' || sqlerrm); end if;
  end;
  select count(*) into n from public.ledger_entries where kind = 'recovery';
  if n <> 1 then failed := failed || ('recovery entries: ' || n); end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'RECOVERY_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'RECOVERY_TESTS_PASSED';
end
$test$;
