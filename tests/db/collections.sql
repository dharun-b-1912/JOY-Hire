-- Run as the database owner. Always ends by raising, so nothing is kept. Success is the message: COLLECTION_TESTS_PASSED
do $test$
declare
  hr constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ac constant uuid := '00000000-0000-4000-8000-0000000000f5';
  cl uuid; va uuid; c uuid; aid uuid; p uuid[] := '{}'; pid uuid; inv uuid; rc uuid; req uuid := gen_random_uuid(); n int; before bigint;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  failed text[] := '{}';
begin
  insert into auth.users (id, email) values (hr, 'hr@test.invalid'), (ac, 'ac@test.invalid');
  insert into public.profiles (id, full_name, role) values (hr, 'HR', 'hr_manager'), (ac, 'Acc', 'accounts');
  if exists (select 1 from public.billing_settings) then
    update public.billing_settings set legal_name = 'JOY Test', address = 'Hosur', state_code = '33';
  else
    insert into public.billing_settings (legal_name, address, state_code) values ('JOY Test', 'Hosur', '33');
  end if;
  insert into public.clients (code, name, gstin) values ('T-I1', 'Near', '33AAAAA0000A1Z5') returning id into cl;
  insert into public.client_agreements (client_id, version, effective_from) values (cl, 1, '2020-01-01');
  insert into public.vacancies (code, client_id, department, designation, headcount) values ('T-V1', cl, 'P', 'O', 9) returning id into va;
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  for i in 1..2 loop
    insert into public.candidates (code, full_name, mobile) values ('T-C' || i, 'P' || i, '699999991' || i) returning id into c;
    insert into public.applications (candidate_id, vacancy_id, stage) values (c, va, 'joining_pending') returning id into aid;
    pid := public.submit_joining(aid, today - 60, 360000, null);
    perform public.decide_joining(pid, true, null);
    p := p || pid;
  end loop;
  select count(*) into before from public.ledger_entries;

  perform set_config('request.jwt.claims', json_build_object('sub', ac, 'role', 'authenticated')::text, true);
  set local role authenticated;
  inv := public.issue_invoice(cl, p, today, 18);  -- two placements: 70771.68
  begin
    perform public.record_receipt(inv, today, 70771.68, 0.01, null, gen_random_uuid());
    failed := failed || 'payment plus TDS above the invoice was accepted'::text;
  exception when others then
    if sqlerrm <> 'more than outstanding' then failed := failed || ('overpayment raised: ' || sqlerrm); end if;
  end;
  rc := public.record_receipt(inv, today, 30000, 0, 'UTR1', req);
  begin
    perform public.record_receipt(inv, today, 30000, 0, 'UTR1', req);
    failed := failed || 'the same submission was recorded twice'::text;
  exception when unique_violation then null;
  end;
  if (select outstanding from public.invoice_balances where id = inv) <> 40771.68 then failed := failed || 'outstanding after part payment'::text; end if;
  if (select status from public.invoice_balances where id = inv) <> 'part_paid' then failed := failed || 'status after part payment'::text; end if;
  begin
    perform public.issue_credit_note(inv, p[1], 1000, 'left', 'refund');
    failed := failed || 'a refund was recorded on an invoice that is not paid'::text;
  exception when others then
    if sqlerrm <> 'invoice not paid' then failed := failed || ('early refund raised: ' || sqlerrm); end if;
  end;
  perform public.record_receipt(inv, today, 37773.88, 2997.80, 'UTR2', gen_random_uuid());
  if (select status from public.invoice_balances where id = inv) <> 'paid' then failed := failed || 'payment with TDS did not close the invoice'::text; end if;
  perform public.reverse_receipt(rc);
  if (select outstanding from public.invoice_balances where id = inv) <> 30000 then failed := failed || 'a reversed receipt did not reopen the invoice'::text; end if;
  begin
    perform public.reverse_receipt(rc);
    failed := failed || 'a receipt was reversed twice'::text;
  exception when unique_violation then null;
  end;
  begin
    perform public.issue_credit_note(inv, p[1], 35385.85, 'left', 'reduce_due');
    failed := failed || 'a credit note above what was invoiced for the placement'::text;
  exception when others then
    if sqlerrm <> 'more than invoiced' then failed := failed || ('big credit raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.issue_credit_note(inv, p[1], 30000.01, 'left', 'reduce_due');
    failed := failed || 'reduce_due above what is outstanding'::text;
  exception when others then
    if sqlerrm <> 'more than outstanding' then failed := failed || ('reduce above outstanding raised: ' || sqlerrm); end if;
  end;
  begin
    perform public.issue_credit_note(inv, p[1], 100, '  ', 'reduce_due');
    failed := failed || 'a credit note without a reason'::text;
  exception when check_violation then null;
  end;
  perform public.issue_credit_note(inv, p[1], 30000, 'left in week 6', 'reduce_due');
  if (select outstanding from public.invoice_balances where id = inv) <> 0 then failed := failed || 'reduce_due did not reduce what is owed'::text; end if;
  if not exists (select 1 from public.credit_notes where invoice_id = inv and number ~ '^CN/\d\d-\d\d/0001$') then failed := failed || 'credit note number'::text; end if;
  perform public.issue_credit_note(inv, p[1], 5385.84, 'rest of it', 'refund');
  if (select outstanding from public.invoice_balances where id = inv) <> 0 then failed := failed || 'a refund changed what is owed'::text; end if;
  -- p[1] is now credited in full, so it may be billed again; p[2] is not.
  begin
    perform public.issue_invoice(cl, array[p[2]], today, 18);
    failed := failed || 'an uncredited placement was billed again'::text;
  exception when others then
    if sqlerrm <> 'not billable' then failed := failed || ('rebill raised: ' || sqlerrm); end if;
  end;
  perform public.issue_invoice(cl, array[p[1]], today, 18);
  reset role;

  select count(*) into n from public.ledger_entries;
  if n <> before then failed := failed || 'billing wrote to the revenue ledger'::text; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.invoice_balances;
  if n <> 0 then failed := failed || 'HR can read invoice balances'::text; end if;
  select count(*) into n from public.receipts;
  if n <> 0 then failed := failed || 'HR can read receipts'::text; end if;
  select count(*) into n from public.credit_notes;
  if n <> 0 then failed := failed || 'HR can read credit notes'::text; end if;
  begin
    perform public.record_receipt(inv, today, 1, 0, null, gen_random_uuid());
    failed := failed || 'HR recorded a payment'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  if cardinality(failed) > 0 then raise exception 'COLLECTION_TESTS_FAILED: %', array_to_string(failed, ' | '); end if;
  raise exception 'COLLECTION_TESTS_PASSED';
end
$test$;
