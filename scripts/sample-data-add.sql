-- Small ZZ sample set for checking screens by role. Run once, as the database owner.
-- Remove with sample-data-remove.sql.
do $add$
declare
  me uuid; cl uuid; va uuid; vb uuid; c uuid; a uuid; p uuid; e uuid; l uuid; i int;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select id into me from public.profiles where role = 'super_admin' and is_active order by id limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.clients (code, name) values ('ZZ-TEST', 'ZZ Test Company') returning id into cl;
  insert into public.client_branches (client_id, name) values (cl, 'ZZ Plant');
  insert into public.client_agreements (client_id, version, effective_from, fee_percent, retention_days) values (cl, 1, '2020-01-01', 8.33, 90);
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('ZZ-V1', cl, 'Production', 'ZZ Operator', 5) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('ZZ-V2', cl, 'Quality', 'ZZ Inspector', 2) returning id into vb;
  -- 1 working, 2 left early (replacement owed), 3 joining waits for approval, 4 interview booked
  for i in 1..4 loop
    insert into public.candidates (code, full_name, mobile) values ('ZZ-C' || i, 'ZZ Person ' || i, '600000000' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage)
    values (c, case when i = 4 then vb else va end, case when i = 4 then 'interview_scheduled' else 'joining_pending' end) returning id into a;
    if i = 4 then
      insert into public.interviews (application_id, at, mode) values (a, now() + interval '2 days', 'in_person');
    else
      p := public.submit_joining(a, today - case i when 1 then 20 when 2 then 60 else 2 end, 360000, null);
      if i < 3 then perform public.decide_joining(p, true, null); end if;
      if i = 1 then
        insert into public.follow_ups (placement_id, day, channel, outcome, risk, remarks, actor) values (p, 7, 'call', 'working', 'low', 'ZZ sample follow-up', me);
      elsif i = 2 then
        e := public.submit_exit(p, today - 30, 'ZZ sample exit');
        perform public.decide_exit(e, true, null, null, null);
      end if;
    end if;
  end loop;
  insert into public.call_leads (full_name, mobile, vacancy_id) values ('ZZ Lead 1', '6000000011', va), ('ZZ Lead 2', '6000000012', va);
end
$add$;
