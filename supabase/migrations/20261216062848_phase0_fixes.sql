create or replace function private.keep_one_super_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'super_admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or not new.is_active) then
    -- Serialise, so two admins cannot demote each other at the same moment.
    perform pg_advisory_xact_lock(hashtext('keep_one_super_admin'));
    -- Someone who was invited but never accepted cannot sign in, so they do not count.
    if not exists (
      select 1 from public.profiles p join auth.users u on u.id = p.id
      where p.role = 'super_admin' and p.is_active and p.id <> old.id
        and u.email_confirmed_at is not null
    ) then
      raise exception 'at least one active Super Admin is required';
    end if;
  end if;
  return coalesce(new, old);
end
$$;

revoke update on public.profiles from authenticated;
grant update (full_name, role, client_id, is_active) on public.profiles to authenticated;
