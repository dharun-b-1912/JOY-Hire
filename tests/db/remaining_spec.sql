-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: REMAINING_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  acc constant uuid := '00000000-0000-4000-8000-0000000000f4';
  cl uuid; br uuid; va uuid; vb uuid; c uuid; aid uuid; pid uuid; r record; n int; failed text[] := '{}';
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (acc, 'acc@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (acc, 'Ac', 'accounts');
  insert into public.clients (code, name) values ('T-R1', 'x') returning id into cl;
  insert into public.client_branches (client_id, name) values (cl, 'North') returning id into br;
  insert into public.vacancies (code, client_id, branch_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, br, 'Prod', 'Fitter', 2, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V2', cl, 'Stores', 'Picker', 1) returning id into vb;
  for i in 1..2 loop
    insert into public.candidates (code, full_name, mobile, recruiter_id) values ('T-C' || i, 'P' || i, '699999994' || i, ra) returning id into c;
    insert into public.applications (candidate_id, vacancy_id) values (c, case i when 1 then va else vb end) returning id into aid;
    insert into public.placements (application_id, candidate_id, client_id, vacancy_id, recruiter_id, employee_name, joining_date, end_date, retention_days, status, submitted_by)
    values (aid, c, cl, case i when 1 then va else vb end, case i when 1 then ra end, 'P' || i, today, today + 89, 90, 'live', hr);
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.dashboard_summary(null, null, cl);
  if (r.live, r.open_vacancies) is distinct from (2, 2) then failed := failed || ('unfiltered: ' || r::text); end if;
  select * into r from public.dashboard_summary(null, null, cl, br);
  if (r.live, r.open_vacancies) is distinct from (1, 1) then failed := failed || ('branch: ' || r::text); end if;
  select * into r from public.dashboard_summary(null, null, cl, null, 'Stores', 'Picker');
  if (r.live, r.open_vacancies) is distinct from (1, 1) then failed := failed || ('department and designation: ' || r::text); end if;
  select * into r from public.dashboard_summary(null, null, cl, null, null, null, ra, 'live');
  if (r.live, r.open_vacancies) is distinct from (1, 1) then failed := failed || ('recruiter and status: ' || r::text); end if;
  select * into r from public.recruiter_activity(null, null) where recruiter_id = ra;
  if r.registered is distinct from 2 or r.interviews is distinct from 0 then failed := failed || ('activity: ' || coalesce(r::text, 'no row')); end if;
  begin
    insert into public.client_files (client_id, kind, path, name, content_type) values (cl, 'agreement', cl || '/a', 'a.pdf', 'application/pdf');
    insert into public.client_files (client_id, kind, path, name, content_type) values (cl, 'logo', cl || '/l', 'l.png', 'image/png');
    insert into storage.objects (bucket_id, name) values ('client-files', cl || '/a'), ('client-files', cl || '/l');
  exception when others then failed := failed || ('HR cannot upload: ' || sqlerrm); end;
  select count(*) into n from public.costs;
  begin
    insert into public.costs (spent_on, category, amount) values (today, 'Rent', 1);
    failed := failed || 'HR added a cost'::text;
  exception when insufficient_privilege then null; end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.client_files where client_id = cl;
  if n <> 1 then failed := failed || ('recruiter should see only the logo, saw ' || n); end if;
  select count(*) into n from storage.objects where bucket_id = 'client-files';
  if n <> 1 then failed := failed || ('recruiter should open only the logo file, can open ' || n); end if;
  select count(*) into n from public.recruiter_activity(null, null);
  if n <> 0 then failed := failed || 'a recruiter sees recruiter activity'::text; end if;
  select id into pid from public.placements where client_id = cl and recruiter_id = ra limit 1;
  begin
    insert into public.follow_ups (placement_id, day, channel, outcome, risk, issues, next_date) values (pid, 1, 'call', 'issue', 'low', '{salary,transport}', today + 2);
  exception when others then failed := failed || ('follow-up with problems: ' || sqlerrm); end;
  begin
    insert into public.follow_ups (placement_id, day, channel, outcome, risk, issues) values (pid, 3, 'call', 'issue', 'low', '{nonsense}');
    failed := failed || 'an unknown problem type was accepted'::text;
  exception when check_violation then null; end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', acc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.costs (spent_on, category, amount) values (today, 'Rent', 100);
    delete from public.costs where category = 'Rent' and amount = 100 and actor = acc;
    get diagnostics n = row_count;
    if n <> 1 then failed := failed || 'accounts cannot remove a cost'::text; end if;
  exception when others then failed := failed || ('accounts costs: ' || sqlerrm); end;
  begin
    select count(*) into n from public.reminder_runs;
    failed := failed || 'reminder runs are readable'::text;
  exception when insufficient_privilege then null; end;
  reset role;

  if cardinality(failed) > 0 then raise exception 'REMAINING_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'REMAINING_TESTS_PASSED';
end
$test$;
