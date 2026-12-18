-- Removes the ZZ sample records and anything added under them. Run as the database owner.
-- Matches only: client code ZZ-TEST or name 'ZZ ...', candidate code 'ZZ-...' or name 'ZZ ...',
-- call leads named 'ZZ ...'. Audit log rows are kept. Uploaded files stay in storage.
do $remove$
declare cl uuid[]; va uuid[]; ca uuid[]; pl uuid[]; ap uuid[]; ld uuid[]; iv uuid[];
begin
  select coalesce(array_agg(id), '{}') into cl from public.clients where code = 'ZZ-TEST' or name like 'ZZ %';
  select coalesce(array_agg(id), '{}') into va from public.vacancies where client_id = any (cl);
  select coalesce(array_agg(id), '{}') into ca from public.candidates where code like 'ZZ-%' or full_name like 'ZZ %';
  select coalesce(array_agg(id), '{}') into ap from public.applications where vacancy_id = any (va) or candidate_id = any (ca);
  select coalesce(array_agg(id), '{}') into pl from public.placements where client_id = any (cl) or application_id = any (ap);
  select coalesce(array_agg(id), '{}') into ld from public.call_leads where full_name like 'ZZ %' or vacancy_id = any (va);
  select coalesce(array_agg(id), '{}') into iv from public.invoices where client_id = any (cl);

  delete from public.credit_notes where invoice_id = any (iv);
  delete from public.receipts where invoice_id = any (iv) and reverses_id is not null;
  delete from public.receipts where invoice_id = any (iv);
  delete from public.invoice_items where invoice_id = any (iv);
  delete from public.invoices where id = any (iv);

  delete from public.client_responses where placement_id = any (pl);
  delete from public.follow_ups where placement_id = any (pl);
  delete from public.placement_exits where placement_id = any (pl);
  delete from public.placement_evidence where placement_id = any (pl);
  delete from public.ledger_entries where placement_id = any (pl) and reverses_id is not null;
  delete from public.ledger_entries where placement_id = any (pl);
  delete from public.placement_fees where placement_id = any (pl);
  -- placements and replacement cases point at each other, so they go in one statement
  with cases as (delete from public.replacement_cases where client_id = any (cl) or original_placement_id = any (pl))
  delete from public.placements where id = any (pl);

  delete from public.interviews where application_id = any (ap);
  delete from public.application_events where application_id = any (ap);
  delete from public.applications where id = any (ap);
  delete from public.kyc_views where document_id in (select id from public.kyc_documents where candidate_id = any (ca));
  delete from public.kyc_documents where candidate_id = any (ca);
  delete from public.erasure_files where candidate_id = any (ca);
  delete from public.candidate_holds where candidate_id = any (ca);
  delete from public.calls where lead_id = any (ld);
  delete from public.call_leads where id = any (ld);
  delete from public.candidates where id = any (ca);

  delete from public.vacancies where id = any (va);
  delete from public.agreement_overrides where agreement_id in (select id from public.client_agreements where client_id = any (cl));
  delete from public.client_agreements where client_id = any (cl);
  delete from public.client_files where client_id = any (cl);
  delete from public.client_contacts where client_id = any (cl);
  delete from public.client_branches where client_id = any (cl);
  -- a Client HR test user cannot exist without a company
  delete from public.profiles where client_id = any (cl);
  delete from public.clients where id = any (cl);
end
$remove$;
