-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: RECRUIT_CALLS_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  rb constant uuid := '00000000-0000-4000-8000-0000000000f3';
  ac constant uuid := '00000000-0000-4000-8000-0000000000f4';
  qa constant uuid := '00000000-0000-4000-8000-0000000000f5';
  mg constant uuid := '00000000-0000-4000-8000-0000000000f6';
  la uuid; lb uuid; k uuid; k2 uuid; n int; l record; failed text[] := '{}';
  checks constant text[] := '{intro,job,professional,screening,remarks}';
begin
  insert into auth.users (id, email) values (hr, 'rc1@test.invalid'), (ra, 'rc2@test.invalid'), (rb, 'rc3@test.invalid'), (ac, 'rc4@test.invalid'), (qa, 'rc5@test.invalid'), (mg, 'rc6@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (rb, 'B', 'recruiter'), (ac, 'Acc', 'accounts'), (qa, 'Q', 'auditor'), (mg, 'M', 'management');
  insert into public.call_leads (full_name, mobile, recruiter_id) values ('LA', '6999999701', ra) returning id into la;
  insert into public.call_leads (full_name, mobile, recruiter_id) values ('LB', '6999999702', rb) returning id into lb;

  perform set_config('request.jwt.claims', json_build_object('sub', ra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.call_leads where id in (la, lb);
  if n <> 1 then failed := failed || 'a recruiter does not see exactly their own leads'::text; end if;
  begin
    insert into public.call_leads (full_name, mobile, recruiter_id) values ('X', '6999999703', rb);
    failed := failed || 'a recruiter imported a lead for someone else'::text;
  exception when insufficient_privilege then null;
  end;
  update public.call_leads set recruiter_id = rb where id = la;
  select count(*) into n from public.call_leads where id = la and recruiter_id = ra;
  if n <> 1 then failed := failed || 'a recruiter reassigned a lead'::text; end if;
  begin
    perform public.save_call(lb, null, true, 'phone', 'interested', 1, 3, 'hi', null, null, false);
    failed := failed || 'a recruiter logged a call on someone else''s lead'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.calls (lead_id, recruiter_id) values (la, ra);
    failed := failed || 'a call was written without save_call'::text;
  exception when insufficient_privilege then null;
  end;

  k := public.save_call(la, null, false, 'phone', null, 1, null, null, null, null, false);
  select * into l from public.call_leads where id = la;
  if l.status <> 'new' or l.round <> 1 then failed := failed || 'a draft moved the lead'::text; end if;
  begin
    perform public.save_call(la, k, true, 'phone', null, 1, 3, 'spoke', null, null, false);
    failed := failed || 'a call was submitted without an outcome'::text;
  exception when check_violation then null;
  end;
  begin
    perform public.save_call(la, k, true, 'phone', 'callback', 1, 3, 'busy now', null, null, false);
    failed := failed || 'a callback was submitted without a time'::text;
  exception when check_violation then null;
  end;
  k2 := public.save_call(la, k, true, 'phone', 'interested', 1, 3, 'wants the job', null, null, false);
  if k2 <> k then failed := failed || 'submitting a draft made a second call'::text; end if;
  select * into l from public.call_leads where id = la;
  if l.status <> 'interested' or l.round <> 2 then failed := failed || 'interested did not move the lead to round 2'::text; end if;
  if l.next_call_at is null or (l.next_call_at at time zone 'Asia/Kolkata')::time <> '10:00' then failed := failed || 'the next round was not booked for 10:00'::text; end if;
  begin
    perform public.save_call(la, k, true, 'phone', 'joined', 2, 3, 'again', null, null, false);
    failed := failed || 'a submitted call was edited'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.audit_call(k, 'pass', checks, 'great');
    failed := failed || 'a recruiter audited a call'::text;
  exception when insufficient_privilege then null;
  end;

  perform public.save_call(la, null, true, 'phone', 'do_not_contact', 2, 1, 'asked us to stop', null, null, false);
  select * into l from public.call_leads where id = la;
  if l.status <> 'do_not_contact' or l.next_call_at is not null then failed := failed || 'do not contact did not stop calling'::text; end if;
  begin
    perform public.save_call(la, null, true, 'phone', 'interested', 2, 1, 'x', null, null, false);
    failed := failed || 'a blocked lead was called again'::text;
  exception when check_violation then null;
  end;
  k2 := null;
  reset role;

  insert into public.calls (lead_id, recruiter_id) values (lb, rb) returning id into k2;

  perform set_config('request.jwt.claims', json_build_object('sub', qa, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.calls where id = k2;
  if n <> 0 then failed := failed || 'the auditor sees a draft'::text; end if;
  select count(*) into n from public.call_leads where id = lb;
  if n <> 0 then failed := failed || 'the auditor sees a lead with no submitted call'::text; end if;
  select count(*) into n from public.call_leads where id = la;
  if n <> 1 then failed := failed || 'the auditor cannot see the lead behind a submitted call'::text; end if;
  select count(*) into n from public.candidates;
  if n <> 0 then failed := failed || 'the auditor can read candidates'::text; end if;
  begin
    perform public.audit_call(k, 'pass', checks, '  ');
    failed := failed || 'an audit without feedback was saved'::text;
  exception when check_violation then null;
  end;
  begin
    perform public.audit_call(k2, 'pass', checks, 'x');
    failed := failed || 'a draft was audited'::text;
  exception when insufficient_privilege then null;
  end;
  perform public.audit_call(k, 'coaching', '{intro,job}', 'explain the shift timings');
  select count(*) into n from public.calls where id = k and verdict = 'coaching' and audited_by = qa;
  if n <> 1 then failed := failed || 'the audit was not recorded'::text; end if;
  begin
    perform public.audit_call(k, 'pass', checks, 'second go');
    failed := failed || 'a call was audited twice'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.call_leads set status = 'new' where id = la;
  select count(*) into n from public.call_leads where id = la and status = 'new';
  if n <> 1 then failed := failed || 'HR could not reopen a blocked lead'::text; end if;
  k2 := public.save_call(la, null, true, 'phone', 'no_answer', 2, null, 'rang out', null, null, false);
  select * into l from public.call_leads where id = la;
  if l.round <> 2 or l.next_call_at is null then failed := failed || 'no answer should keep the round and book a retry'::text; end if;
  begin
    perform public.audit_call(k2, 'pass', checks, 'my own call');
    failed := failed || 'someone audited their own call'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', mg, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.call_leads where id in (la, lb);
  if n <> 2 then failed := failed || 'management does not see all leads'::text; end if;
  begin
    perform public.save_call(lb, null, true, 'phone', 'interested', 1, 1, 'x', null, null, false);
    failed := failed || 'management logged a call'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ac, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select (select count(*) from public.call_leads) + (select count(*) from public.calls) into n;
  if n <> 0 then failed := failed || 'accounts can read calls'::text; end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'RECRUIT_CALLS_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'RECRUIT_CALLS_TESTS_PASSED';
end
$test$;
