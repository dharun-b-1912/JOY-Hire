-- A client user has a client only while both they and the company are active.
create or replace function private.my_client_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.client_id
  from public.profiles p
  join public.clients c on c.id = p.client_id and c.is_active
  where p.id = (select auth.uid()) and p.is_active
$$;

-- Client users have no select policy on placements; this fixed column list is all they get.
create function private.portal_placements()
returns table (id uuid, code text, employee_name text, employee_code text, designation text, department text, branch text,
               joining_date date, end_date date, status text, last_working_date date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.code, p.employee_name, p.employee_code, v.designation, v.department, b.name,
         p.joining_date, p.end_date, p.status, p.last_working_date
  from public.placements p
  join public.vacancies v on v.id = p.vacancy_id
  left join public.client_branches b on b.id = v.branch_id and b.client_id = p.client_id
  where (select private.my_role()) = 'client_hr'
    and p.client_id = (select private.my_client_id())
    and p.status <> 'rejected'
  order by p.joining_date desc, p.id
$$;
revoke execute on function private.portal_placements() from public, anon;
grant execute on function private.portal_placements() to authenticated;

create function public.portal_placements()
returns table (id uuid, code text, employee_name text, employee_code text, designation text, department text, branch text,
               joining_date date, end_date date, status text, last_working_date date)
language sql stable set search_path = '' as $$
  select * from private.portal_placements()
$$;
revoke execute on function public.portal_placements() from public, anon;
grant execute on function public.portal_placements() to authenticated;
