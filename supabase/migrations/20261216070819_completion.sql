insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

create table public.placement_evidence (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references public.placements (id),
  path text not null unique check (starts_with(path, placement_id::text || '/')),
  uploaded_by uuid not null default auth.uid() references public.profiles (id),
  at timestamptz not null default now()
);
create index placement_evidence_placement_idx on public.placement_evidence (placement_id);
create index placement_evidence_uploaded_by_idx on public.placement_evidence (uploaded_by);
create trigger audit after insert or update or delete on public.placement_evidence for each row execute function private.audit();

alter table public.placement_evidence enable row level security;
revoke all on public.placement_evidence from anon, authenticated;
grant select on public.placement_evidence to authenticated;
grant insert (placement_id, path) on public.placement_evidence to authenticated;

create policy placement_evidence_select on public.placement_evidence for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'hr_manager', 'accounts'));
create policy placement_evidence_insert on public.placement_evidence for insert to authenticated with check (
  (select private.my_role()) in ('super_admin', 'hr_manager') and starts_with(path, placement_id::text || '/'));
-- Upload only. Files are read through the evidence-file edge function.
create policy evidence_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'evidence' and (select private.my_role()) in ('super_admin', 'hr_manager'));

-- Moves a placement to completed and secures its fee. Callers check role, state and lock first.
create function private.secure_placement(p_placement uuid, p_evidence uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from public.placement_evidence e
    join storage.objects o on o.bucket_id = 'evidence' and o.name = e.path
    where e.id = p_evidence and e.placement_id = p_placement
  ) then
    raise exception 'evidence required';
  end if;
  update public.placements set status = 'completed' where id = p_placement;
  insert into public.ledger_entries (placement_id, kind, amount, actor)
  select p_placement, 'secured', sum(amount), auth.uid()
  from public.ledger_entries where placement_id = p_placement and kind in ('fee', 'correction');
end
$$;
revoke execute on function private.secure_placement(uuid, uuid) from public, anon, authenticated;

create function private.confirm_completion(p_placement uuid, p_evidence uuid, p_remarks text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.placements;
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'hr_manager') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into p from public.placements where id = p_placement for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p.status <> 'live' then raise exception 'not live'; end if;
  if (now() at time zone 'Asia/Kolkata')::date <= p.end_date then raise exception 'period not over'; end if;
  perform private.secure_placement(p.id, p_evidence);
  if nullif(btrim(p_remarks), '') is not null then
    update public.placements set decision_remarks = btrim(p_remarks) where id = p.id;
  end if;
end
$$;

create function public.confirm_completion(p_placement uuid, p_evidence uuid, p_remarks text) returns void
language sql security invoker set search_path = '' as $$ select private.confirm_completion(p_placement, p_evidence, p_remarks) $$;
revoke execute on function private.confirm_completion(uuid, uuid, text), public.confirm_completion(uuid, uuid, text) from public, anon;
grant execute on function private.confirm_completion(uuid, uuid, text), public.confirm_completion(uuid, uuid, text) to authenticated;
