-- KYC files are served by the kyc-file edge function only; no user can read or sign them in Storage.
drop policy kyc_files_select on storage.objects;
drop function private.viewed_kyc(text);

-- Exceptions belong to the terms they were saved with: only the creating transaction can add them.
drop policy overrides_insert on public.agreement_overrides;
create policy overrides_insert on public.agreement_overrides for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager')
  and exists (select 1 from public.client_agreements a where a.id = agreement_id and a.created_at = now()));
