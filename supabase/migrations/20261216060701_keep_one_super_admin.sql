create function private.keep_one_super_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'super_admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or not new.is_active) then
    -- Serialise, so two admins cannot demote each other at the same moment.
    perform pg_advisory_xact_lock(hashtext('keep_one_super_admin'));
    if not exists (
      select 1 from public.profiles
      where role = 'super_admin' and is_active and id <> old.id
    ) then
      raise exception 'at least one active Super Admin is required';
    end if;
  end if;
  return coalesce(new, old);
end
$$;

revoke execute on function private.keep_one_super_admin() from public;

create trigger keep_one_super_admin before update or delete on public.profiles
  for each row execute function private.keep_one_super_admin();
