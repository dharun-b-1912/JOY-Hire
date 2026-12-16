-- Read-only counts for the home screen. Invoker: each caller counts only the rows their own policies allow.
create function public.dashboard_summary(p_from date, p_to date, p_client uuid)
returns table (pending int, live int, completed int, left_early int, open_vacancies int, open_replacements int, overdue_replacements int)
language sql stable security invoker set search_path = '' as $$
  select p.*, v.n, r.open, r.overdue
  from (
    select count(*) filter (where status = 'pending_approval')::int,
      count(*) filter (where status = 'live')::int,
      count(*) filter (where status = 'completed')::int,
      count(*) filter (where status = 'left_early')::int
    from public.placements
    where (p_from is null or joining_date >= p_from)
      and (p_to is null or joining_date <= p_to)
      and (p_client is null or client_id = p_client)
  ) p,
  (select count(*)::int as n from public.vacancies where status = 'open' and (p_client is null or client_id = p_client)) v,
  (select count(*)::int as open,
     count(*) filter (where deadline < (now() at time zone 'Asia/Kolkata')::date)::int as overdue
   from public.replacement_cases where status = 'open' and (p_client is null or client_id = p_client)) r
$$;
revoke execute on function public.dashboard_summary(date, date, uuid) from public, anon;
grant execute on function public.dashboard_summary(date, date, uuid) to authenticated;
