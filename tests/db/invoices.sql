-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: INVOICE_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ra constant uuid := '00000000-0000-4000-8000-0000000000f2';
  ac constant uuid := '00000000-0000-4000-8000-0000000000f5';
  cl uuid; far uuid; late uuid; va uuid; vf uuid; vl uuid; c uuid; aid uuid; p uuid[] := '{}'; pid uuid; e uuid; cs uuid; rep uuid; i1 uuid; i2 uuid; r record; n int;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  who uuid; t record; failed text[] := '{}'; vp uuid; paise uuid; nogst uuid; i3 uuid;
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ra, 'ra@test.invalid'), (ac, 'ac@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ra, 'A', 'recruiter'), (ac, 'Acc', 'accounts');
  if exists (select 1 from public.billing_settings) then
    update public.billing_settings set legal_name = 'JOY Test', address = 'Hosur', state_code = '33';
  else
    insert into public.billing_settings (legal_name, address, state_code) values ('JOY Test', 'Hosur', '33');
  end if;
  insert into public.clients (code, name, gstin) values ('T-I1', 'Near', '33AAAAA0000A1Z5') returning id into cl;
  insert into public.clients (code, name, gstin) values ('T-I2', 'Far', '29AAAAA0000A1Z5') returning id into far;
  insert into public.clients (code, name, gstin, invoice_on) values ('T-I3', 'Late', '33AAAAA0000A1Z5', 'completion') returning id into late;
  insert into public.client_agreements (client_id, version, effective_from, credit_days) values (cl, 1, '2020-01-01', 45), (far, 1, '2020-01-01', null), (late, 1, '2020-01-01', null);
  insert into public.vacancies (code, client_id, department, designation, headcount, recruiter_id) values ('T-V1', cl, 'P', 'O', 9, ra) returning id into va;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V2', far, 'P', 'O', 9) returning id into vf;
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V3', late, 'P', 'O', 9) returning id into vl;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  -- 1, 2: live at Near. 3: left early at Near. 4: live at Far. 5: live at Late. 6: waiting for approval at Near.
  for i in 1..6 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999992' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, case i when 4 then vf when 5 then vl else va end, 'joining_pending') returning id into aid;
    pid := public.submit_joining(aid, today - 60, 360000, null);
    if i < 6 then perform public.decide_joining(pid, true, null); end if;
    p := p || pid;
  end loop;
  e := public.submit_exit(p[3], today - 30, 'left');
  perform public.decide_exit(e, true, null, null, null);
  select id into cs from public.replacement_cases where original_placement_id = p[3];
  insert into public.candidates (code, full_name, mobile) values ('T-C7', 'P7', '6999999927') returning id into c;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into aid;
  rep := public.submit_replacement_joining(cs, aid, today - 20, null);
  perform public.decide_joining(rep, true, null);

  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V4', cl, 'P', 'O', 9) returning id into vp;
  insert into public.candidates (code, full_name, mobile) values ('T-C8', 'P8', '6999999928') returning id into c;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c, vp, 'joining_pending') returning id into aid;
  paise := public.submit_joining(aid, today - 60, 345679.23, null);
  perform public.decide_joining(paise, true, null);
  insert into public.candidates (code, full_name, mobile) values ('T-C9', 'P9', '6999999929') returning id into c;
  insert into public.applications (candidate_id, vacancy_id, stage) values (c, vp, 'joining_pending') returning id into aid;
  nogst := public.submit_joining(aid, today - 60, 360000, null);
  perform public.decide_joining(nogst, true, null);
  update public.placement_fees set gst_applicable = false where placement_id = nogst;

  foreach who in array array[hr, ra] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      perform public.issue_invoice(cl, array[p[1]], today, 18);
      failed := failed || ('invoice issued by ' || who);
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', ac, 'role', 'authenticated')::text, true);
  set local role authenticated;
  for t in select * from (values
    ('left early', cl, p[3], 'not billable'), ('replacement', cl, rep, 'not billable'), ('not approved', cl, p[6], 'not billable'),
    ('other client', cl, p[4], 'not billable'), ('bills on completion', late, p[5], 'not billable')
  ) as v(label, client, placement, expected) loop
    begin
      perform public.issue_invoice(t.client, array[t.placement], today, 18);
      failed := failed || ('invoiced: ' || t.label);
    exception when others then
      if sqlerrm <> t.expected then failed := failed || (t.label || ' raised: ' || sqlerrm); end if;
    end;
  end loop;
  begin
    perform public.issue_invoice(cl, array[p[1], p[1]], today, 18);
    failed := failed || 'same placement twice on one invoice'::text;
  exception when others then
    if sqlerrm <> 'not billable' then failed := failed || ('duplicate raised: ' || sqlerrm); end if;
  end;

  i1 := public.issue_invoice(cl, array[p[1]], date '2026-03-31', 18);
  select * into r from public.invoices where id = i1;
  if (r.number, r.taxable, r.cgst, r.sgst, r.igst, r.total, r.due_date) is distinct from ('JOY/25-26/0001', 29988.00, 2698.92, 2698.92, 0.00, 35385.84, date '2026-05-15') then
    failed := failed || ('intra-state: ' || r::text);
  end if;
  begin
    perform public.issue_invoice(cl, array[p[1]], today, 18);
    failed := failed || 'a placement was invoiced twice'::text;
  exception when others then
    if sqlerrm <> 'not billable' then failed := failed || ('second invoice raised: ' || sqlerrm); end if;
  end;
  i2 := public.issue_invoice(far, array[p[4]], date '2026-04-01', 18);
  select * into r from public.invoices where id = i2;
  if (r.number, r.cgst, r.sgst, r.igst, r.total, r.due_date) is distinct from ('JOY/26-27/0001', 0.00, 0.00, 5397.84, 35385.84, date '2026-05-01') then
    failed := failed || ('inter-state, new year: ' || r::text);
  end if;
  i2 := public.issue_invoice(cl, array[p[2]], date '2026-04-02', 18);
  if (select number from public.invoices where id = i2) <> 'JOY/26-27/0002' then failed := failed || 'numbering did not continue without a gap'::text; end if;
  -- A fee with paise: the whole line can be credited, to the paisa, and billed again.
  i3 := public.issue_invoice(cl, array[paise], today, 18);
  if (select total from public.invoices where id = i3) <> 33978.20 then failed := failed || 'paise invoice total'::text; end if;
  begin
    perform public.issue_credit_note(i3, paise, 33978.20, 'left', 'reduce_due');
    if (select outstanding from public.invoice_balances where id = i3) <> 0 then failed := failed || 'paise invoice still owed after a full credit'::text; end if;
    perform public.issue_invoice(cl, array[paise], today, 18);
  exception when others then
    failed := failed || ('paise credit in full: ' || sqlerrm);
  end;
  begin
    perform public.issue_invoice(cl, array[nogst], today, 18);
    failed := failed || 'GST charged where the terms say no GST'::text;
  exception when others then
    if sqlerrm <> 'gst not applicable' then failed := failed || ('no-GST raised: ' || sqlerrm); end if;
  end;
  i3 := public.issue_invoice(cl, array[nogst], today, 0);
  if (select total from public.invoices where id = i3) <> 29988.00 then failed := failed || 'no-GST invoice total'::text; end if;
  perform public.issue_credit_note(i3, nogst, 29988.00, 'undo', 'reduce_due');
  reset role;
  update public.placement_fees set gst_applicable = true where placement_id = p[6];
  update public.placement_fees set gst_applicable = false where placement_id = nogst;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.decide_joining(p[6], true, null);
  perform set_config('request.jwt.claims', json_build_object('sub', ac, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.issue_invoice(cl, array[p[6], nogst], today, 0);
    failed := failed || 'GST and no-GST placements on one invoice'::text;
  exception when others then
    if sqlerrm <> 'mixed gst terms' then failed := failed || ('mixed raised: ' || sqlerrm); end if;
  end;
  begin
    update public.invoices set total = 1 where id = i1;
    failed := failed || 'an invoice was edited'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.invoices where id = i1;
    failed := failed || 'an invoice was deleted'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.invoices;
  if n <> 0 then failed := failed || 'HR can read invoices'::text; end if;
  select count(*) into n from public.billing_settings;
  if n <> 0 then failed := failed || 'HR can read billing settings'::text; end if;
  reset role;

  if cardinality(failed) > 0 then raise exception 'INVOICE_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'INVOICE_TESTS_PASSED';
end
$test$;
