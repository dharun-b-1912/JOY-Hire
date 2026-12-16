-- Invoker: the caller's own RLS decides which ledger rows are summed, so a recruiter gets zeros.
create function public.revenue_summary(p_from date, p_to date, p_client uuid)
returns table (gross numeric, under_guarantee numeric, secured numeric, reversed numeric, net numeric)
language sql stable security invoker set search_path = '' as $$
  select
    coalesce(sum(l.amount) filter (where l.kind in ('fee', 'correction')), 0),
    coalesce(sum(l.amount) filter (where l.kind in ('fee', 'correction') and p.status = 'live'), 0),
    coalesce(sum(l.amount) filter (where l.kind = 'secured'), 0),
    coalesce(-sum(l.amount) filter (where l.kind = 'reversal'), 0),
    coalesce(sum(l.amount) filter (where l.kind <> 'secured'), 0)
  from public.ledger_entries l
  join public.placements p on p.id = l.placement_id
  where (p_from is null or p.joining_date >= p_from)
    and (p_to is null or p.joining_date <= p_to)
    and (p_client is null or p.client_id = p_client)
$$;
revoke execute on function public.revenue_summary(date, date, uuid) from public, anon;
grant execute on function public.revenue_summary(date, date, uuid) to authenticated;
