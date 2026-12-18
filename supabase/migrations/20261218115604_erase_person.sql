-- Deleting a person's data on request (DPDP). Placement and money records stay, without the person in them.
alter table public.candidates alter column mobile drop not null;
alter table public.candidates add column erased_at timestamptz;
alter table public.candidates add constraint candidates_mobile_or_erased check (mobile is not null or erased_at is not null);

-- Identity files still to be removed from storage. SQL cannot remove the files themselves.
create table public.erasure_files (
  path text primary key,
  candidate_id uuid not null references public.candidates (id)
);
create index erasure_files_candidate_idx on public.erasure_files (candidate_id);
alter table public.erasure_files enable row level security;
revoke all on public.erasure_files from anon, authenticated;
grant select, delete on public.erasure_files to authenticated;
create policy erasure_files_select on public.erasure_files for select to authenticated using ((select private.my_role()) = 'super_admin');
create policy erasure_files_delete on public.erasure_files for delete to authenticated using ((select private.my_role()) = 'super_admin');

-- Only files already listed for erasure: this is not a way round the logged KYC view.
create policy kyc_erasure_select on storage.objects for select to authenticated using (
  bucket_id = 'kyc' and (select private.my_role()) = 'super_admin' and exists (select 1 from public.erasure_files f where f.path = name));
create policy kyc_erasure_delete on storage.objects for delete to authenticated using (
  bucket_id = 'kyc' and (select private.my_role()) = 'super_admin' and exists (select 1 from public.erasure_files f where f.path = name));

-- The log keeps who did what and when; the person's details inside it are removed.
create function private.scrub_audit(p_ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare keys constant text[] := '{full_name,mobile,alt_mobile,email,dob,gender,current_address,permanent_address,district,state,pincode,preferred_location,emergency_contact,qualification,specialization,institution,passing_year,certifications,skills,languages,previous_employer,previous_designation,previous_jobs,current_salary,expected_salary,notice_days,preferred_designation,source,consent_purpose,employee_name,employee_code,remarks,decision_remarks,reason,id_last4,feedback,recording_url,location,language,job_role}';
begin
  update public.audit_log set old = old - keys, new = new - keys where row_id = any (p_ids);
end
$$;
revoke execute on function private.scrub_audit(text[]) from public, anon, authenticated;

create function private.erase_leads(p_mobiles text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare ids text[];
begin
  select coalesce(array_agg(x.id::text), '{}') into ids from (
    select l.id from public.call_leads l where l.mobile = any (p_mobiles)
    union all
    select c.id from public.calls c join public.call_leads l on l.id = c.lead_id where l.mobile = any (p_mobiles)) x;
  delete from public.calls c using public.call_leads l where l.id = c.lead_id and l.mobile = any (p_mobiles);
  delete from public.call_leads where mobile = any (p_mobiles);
  perform private.scrub_audit(ids);
end
$$;
revoke execute on function private.erase_leads(text[]) from public, anon, authenticated;

create function private.erase_person(p_candidate uuid, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.candidates; placed uuid[]; apps uuid[]; ids text[];
begin
  if coalesce((select private.my_role())::text, '') <> 'super_admin' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into c from public.candidates where id = p_candidate and erased_at is null for update;
  if not found then raise exception 'no such person' using errcode = 'P0002'; end if;
  if upper(btrim(coalesce(p_confirm, ''))) <> c.code then raise exception 'the code does not match' using errcode = '22023'; end if;
  -- While someone is under guarantee JOY still has to reach them and prove they are working.
  if exists (select 1 from public.placements p where p.candidate_id = c.id and p.status in ('live', 'pending_approval')) then
    raise exception 'still under guarantee' using errcode = '55000';
  end if;

  select coalesce(array_agg(id), '{}') into placed from public.placements where candidate_id = c.id;
  select coalesce(array_agg(id), '{}') into apps from public.applications where candidate_id = c.id;

  insert into public.erasure_files (path, candidate_id)
  select d.path, c.id from public.kyc_documents d where d.candidate_id = c.id on conflict do nothing;
  update public.kyc_documents set id_last4 = null, remarks = null where candidate_id = c.id;
  update public.candidates set full_name = 'Deleted person', mobile = null, erased_at = now(), alt_mobile = null, email = null, dob = null,
    gender = null, current_address = null, permanent_address = null, district = null, state = null, pincode = null,
    preferred_location = null, emergency_contact = null, qualification = null, specialization = null, institution = null,
    passing_year = null, certifications = null, skills = '{}', languages = '{}', experience_months = null, previous_employer = null,
    previous_designation = null, previous_jobs = '[]', current_salary = null, expected_salary = null, notice_days = null,
    preferred_designation = null, source = null, consent_at = null, consent_purpose = null
  where id = c.id;
  delete from public.candidate_holds where candidate_id = c.id;
  update public.applications set stage = 'not_interested'
    where candidate_id = c.id and stage not in ('rejected', 'not_interested', 'offer_declined', 'no_show')
      and id not in (select application_id from public.placements where candidate_id = c.id);
  update public.application_events set remarks = null where application_id = any (apps);
  update public.interviews set remarks = null where application_id = any (apps);
  update public.placements set employee_name = 'Deleted person', employee_code = null, decision_remarks = null where id = any (placed);
  update public.follow_ups set remarks = null where placement_id = any (placed);
  update public.client_responses set remarks = null where placement_id = any (placed);
  update public.placement_exits set reason = 'Removed on request', decision_remarks = null where placement_id = any (placed);

  perform private.erase_leads(array_remove(array[c.mobile, regexp_replace(coalesce(c.alt_mobile, ''), '\D', '', 'g')], ''));

  select array_agg(x) into ids from (
    select c.id::text as x
    union all select unnest(placed)::text
    union all select unnest(apps)::text
    union all select id::text from public.kyc_documents where candidate_id = c.id
    union all select id::text from public.interviews where application_id = any (apps)
    union all select id::text from public.application_events where application_id = any (apps)
    union all select id::text from public.follow_ups where placement_id = any (placed)
    union all select id::text from public.client_responses where placement_id = any (placed)
    union all select id::text from public.placement_exits where placement_id = any (placed)
    union all select row_id from public.audit_log where table_name = 'candidate_holds' and coalesce(new, old)->>'candidate_id' = c.id::text
  ) t;
  perform private.scrub_audit(ids);
end
$$;

-- Someone who is only in the call queue, confirmed by their number.
create function private.erase_lead(p_lead uuid, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  if coalesce((select private.my_role())::text, '') <> 'super_admin' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select mobile into m from public.call_leads where id = p_lead for update;
  if not found then raise exception 'no such person' using errcode = 'P0002'; end if;
  if right(regexp_replace(coalesce(p_confirm, ''), '\D', '', 'g'), 10) <> m then raise exception 'the number does not match' using errcode = '22023'; end if;
  if exists (select 1 from public.candidates where mobile = m) then raise exception 'is a candidate' using errcode = '55000'; end if;
  perform private.erase_leads(array[m]);
end
$$;

create function public.erase_person(p_candidate uuid, p_confirm text) returns void
language sql security invoker set search_path = '' as $$ select private.erase_person(p_candidate, p_confirm) $$;
create function public.erase_lead(p_lead uuid, p_confirm text) returns void
language sql security invoker set search_path = '' as $$ select private.erase_lead(p_lead, p_confirm) $$;
revoke execute on function private.erase_person(uuid, text), private.erase_lead(uuid, text), public.erase_person(uuid, text), public.erase_lead(uuid, text) from public, anon;
grant execute on function private.erase_person(uuid, text), private.erase_lead(uuid, text), public.erase_person(uuid, text), public.erase_lead(uuid, text) to authenticated;
