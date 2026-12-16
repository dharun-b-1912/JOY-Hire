-- KYC access tests. Run as the database owner. Always ends by raising,
-- so nothing is kept. Success is the message: KYC_TESTS_PASSED
do $test$
declare
  u constant uuid := '00000000-0000-4000-8000-0000000000f1';
  c uuid; nc uuid; d uuid; p text; n int; failed text[] := '{}';
begin
  insert into auth.users (id, email) values (u, 'u@test.invalid');
  insert into public.profiles (id, full_name, role) values (u, 'U', 'recruiter');
  insert into public.candidates (full_name, mobile, consent_at, consent_purpose) values ('Yes', '6000000001', now(), 'test') returning id into c;
  insert into public.candidates (full_name, mobile) values ('No', '6000000002') returning id into nc;
  p := c::text || '/' || gen_random_uuid();
  insert into storage.objects (bucket_id, name) values ('kyc', p);

  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.kyc_documents (candidate_id, kind, path) values (c, 'aadhaar', p) returning id into d;
  begin
    insert into public.kyc_documents (candidate_id, kind, path) values (nc, 'aadhaar', nc::text || '/' || gen_random_uuid());
    failed := failed || 'a document was added without consent'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('kyc', nc::text || '/' || gen_random_uuid());
    failed := failed || 'a file was uploaded without consent'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.kyc_documents (candidate_id, kind, path, status) values (c, 'pan', c::text || '/' || gen_random_uuid(), 'verified');
    failed := failed || 'recruiter inserted an already-verified document'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.kyc_documents (candidate_id, kind, path) values (c, 'pan', nc::text || '/x');
    failed := failed || 'a document pointed at another candidate''s folder'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from storage.objects where bucket_id = 'kyc' and name = p;
  if n <> 0 then failed := failed || 'file readable without a logged view'::text; end if;
  if public.open_kyc_document(d) is distinct from p then failed := failed || 'open did not return the path'::text; end if;
  select count(*) into n from storage.objects where bucket_id = 'kyc' and name = p;
  if n <> 1 then failed := failed || 'file not readable after a logged view'::text; end if;
  begin
    perform public.verify_kyc_document(d, 'verified', null);
    failed := failed || 'recruiter verified a document'::text;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.kyc_views (document_id, path, viewer) values (d, p, u);
    failed := failed || 'a view row could be forged'::text;
  exception when insufficient_privilege then null;
  end;
  reset role;

  select count(*) into n from public.kyc_views where document_id = d;
  if n <> 1 or not exists (select 1 from public.kyc_views where document_id = d and viewer = u) then
    failed := failed || 'opening did not write exactly one view row for the caller'::text;
  end if;
  update public.kyc_views set at = now() - interval '2 minutes' where document_id = d;
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'kyc' and name = p;
  if n <> 0 then failed := failed || 'file readable after the view expired'::text; end if;
  reset role;

  update public.profiles set role = 'accounts' where id = u;
  set local role authenticated;
  begin
    perform public.open_kyc_document(d);
    failed := failed || 'accounts opened a KYC file'::text;
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.kyc_documents;
  if n <> 0 then failed := failed || 'accounts can list KYC documents'::text; end if;
  reset role;

  update public.profiles set role = 'hr_manager' where id = u;
  set local role authenticated;
  perform public.verify_kyc_document(d, 'verified', 'ok');
  reset role;
  if not exists (select 1 from public.kyc_documents where id = d and status = 'verified' and verifier_id = u and verified_at is not null) then
    failed := failed || 'hr_manager verification was not recorded'::text;
  end if;

  if cardinality(failed) > 0 then
    raise exception 'KYC_TESTS_FAILED: %', array_to_string(failed, ' | ');
  end if;
  raise exception 'KYC_TESTS_PASSED';
end
$test$;
