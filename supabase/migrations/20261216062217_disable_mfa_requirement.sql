-- Two-factor is switched off for now. To bring it back, restore the aal2 condition from the foundation migration.
create or replace function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
$$;
