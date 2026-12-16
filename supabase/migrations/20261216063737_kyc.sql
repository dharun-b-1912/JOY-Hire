insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kyc', 'kyc', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

alter table public.candidates add column consent_at timestamptz, add column consent_purpose text;

create table public.kyc_documents (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates (id),
  kind text not null check (kind in ('aadhaar', 'pan', 'photo', 'resume', 'education', 'experience', 'bank', 'other')),
  path text not null unique,
  id_last4 text check (id_last4 ~ '^[0-9A-Z]{4}$'),
  status text not null default 'submitted' check (status in ('pending', 'submitted', 'under_verification', 'verified', 'rejected', 'resubmission_required')),
  verifier_id uuid references public.profiles (id),
  verified_at timestamptz,
  remarks text,
  created_at timestamptz not null default now()
);
create index kyc_documents_candidate_idx on public.kyc_documents (candidate_id);
create index kyc_documents_verifier_idx on public.kyc_documents (verifier_id);

create table public.kyc_views (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.kyc_documents (id),
  path text not null,
  viewer uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index kyc_views_document_idx on public.kyc_views (document_id);
create index kyc_views_viewer_idx on public.kyc_views (viewer, path, at);

create trigger audit after insert or update or delete on public.kyc_documents for each row execute function private.audit();

alter table public.kyc_documents enable row level security;
alter table public.kyc_views enable row level security;
revoke all on public.kyc_documents, public.kyc_views from anon, authenticated;
grant select on public.kyc_documents, public.kyc_views to authenticated;
grant insert (candidate_id, kind, path, id_last4) on public.kyc_documents to authenticated;

create function private.may_add_kyc(p_path text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.my_role() in ('super_admin', 'hr_manager', 'recruiter')
    and exists (select 1 from public.candidates c
                where c.id::text = split_part(p_path, '/', 1) and c.consent_at is not null)
$$;

create function private.viewed_kyc(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.kyc_views v
                 where v.viewer = auth.uid() and v.path = p_path and v.at > now() - interval '60 seconds')
    and private.my_role() in ('super_admin', 'management', 'hr_manager', 'recruiter')
$$;

create policy kyc_documents_select on public.kyc_documents for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'recruiter'));
create policy kyc_documents_insert on public.kyc_documents for insert to authenticated with check (
  private.may_add_kyc(path) and split_part(path, '/', 1) = candidate_id::text);
create policy kyc_views_select on public.kyc_views for select to authenticated using (
  (select private.my_role()) = 'super_admin');

-- shortcut: within the 60s window the viewer could sign a longer URL for the file they just opened; serve files through the server if that matters.
create policy kyc_files_select on storage.objects for select to authenticated using (
  bucket_id = 'kyc' and private.viewed_kyc(name));
create policy kyc_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'kyc' and private.may_add_kyc(name));

create function private.open_kyc_document(p_document uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare p text;
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'management', 'hr_manager', 'recruiter') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select path into p from public.kyc_documents where id = p_document;
  if p is null then raise exception 'document not found'; end if;
  insert into public.kyc_views (document_id, path, viewer) values (p_document, p, auth.uid());
  return p;
end
$$;

create function private.verify_kyc_document(p_document uuid, p_status text, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('under_verification', 'verified', 'rejected', 'resubmission_required') then
    raise exception 'invalid status' using errcode = '23514';
  end if;
  update public.kyc_documents
  set status = p_status, remarks = p_remarks, verifier_id = auth.uid(), verified_at = now()
  where id = p_document;
  if not found then raise exception 'document not found'; end if;
end
$$;

create function public.open_kyc_document(p_document uuid) returns text
language sql security invoker set search_path = '' as $$ select private.open_kyc_document(p_document) $$;
create function public.verify_kyc_document(p_document uuid, p_status text, p_remarks text) returns void
language sql security invoker set search_path = '' as $$ select private.verify_kyc_document(p_document, p_status, p_remarks) $$;

revoke execute on function private.may_add_kyc(text), private.viewed_kyc(text),
  private.open_kyc_document(uuid), private.verify_kyc_document(uuid, text, text),
  public.open_kyc_document(uuid), public.verify_kyc_document(uuid, text, text) from public, anon;
grant execute on function private.may_add_kyc(text), private.viewed_kyc(text),
  private.open_kyc_document(uuid), private.verify_kyc_document(uuid, text, text),
  public.open_kyc_document(uuid), public.verify_kyc_document(uuid, text, text) to authenticated;
