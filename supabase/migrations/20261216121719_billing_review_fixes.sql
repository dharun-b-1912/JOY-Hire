-- Review fixes: per-person invoice totals (paise rounding) and the agreement's "GST applies" setting.
alter table public.invoice_items add column total numeric(12,2);
update public.invoice_items it set total = round(it.amount * (100 + i.gst_percent) / 100, 2) from public.invoices i where i.id = it.invoice_id;
alter table public.invoice_items alter column total set not null;

create or replace function private.issue_invoice(p_client uuid, p_placements uuid[], p_issue date, p_gst_percent numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s public.billing_settings; c public.clients;
  v_taxable numeric; v_days int; n int; same_state boolean; v_gst_kinds int; v_gst_applies boolean;
  v_cgst numeric := 0; v_igst numeric := 0; new_id uuid;
begin
  perform private.billing_guard();
  if p_issue is null or p_issue > (now() at time zone 'Asia/Kolkata')::date or p_gst_percent is null or p_gst_percent < 0 or p_gst_percent > 100 then
    raise exception 'invalid invoice values' using errcode = '23514';
  end if;
  select * into s from public.billing_settings;
  if not found then raise exception 'billing details missing'; end if;
  select * into c from public.clients where id = p_client;
  if not found or coalesce(cardinality(p_placements), 0) = 0 then raise exception 'not billable'; end if;
  if p_gst_percent > 0 and coalesce(c.gstin, '') !~ '^[0-9]{2}' then raise exception 'client gstin missing'; end if;

  select count(*), sum(f.fee), min(coalesce(a.credit_days, 30)), count(distinct coalesce(f.gst_applicable, true)), bool_and(coalesce(f.gst_applicable, true))
    into n, v_taxable, v_days, v_gst_kinds, v_gst_applies
  from public.placements p
  join public.placement_fees f on f.placement_id = p.id and f.fee > 0
  left join public.client_agreements a on a.id = f.agreement_id
  where p.id = any (p_placements) and p.client_id = p_client and p.attempt = 0
    and (p.status = 'completed'
      or (p.status = 'live' and c.invoice_on = 'joining')
      or (p.status = 'left_early' and exists (select 1 from public.ledger_entries l where l.placement_id = p.id and l.kind = 'recovery')))
    -- not already on an invoice, unless that line has been credited in full
    and not exists (
      select 1 from public.invoice_items it join public.invoices i on i.id = it.invoice_id
      where it.placement_id = p.id
        and coalesce((select sum(cn.total) from public.credit_notes cn where cn.invoice_id = i.id and cn.placement_id = p.id), 0)
            < it.total);
  if n <> cardinality(p_placements) then raise exception 'not billable'; end if;

  if v_gst_kinds > 1 then raise exception 'mixed gst terms'; end if;
  if p_gst_percent > 0 and not v_gst_applies then raise exception 'gst not applicable'; end if;

  same_state := left(c.gstin, 2) = s.state_code;
  -- Tax is rounded per person, so each line's total is exactly what a credit note for that person can reach.
  if p_gst_percent > 0 then
    if same_state then
      select sum(round(f.fee * p_gst_percent / 200, 2)) into v_cgst from public.placement_fees f where f.placement_id = any (p_placements);
    else
      select sum(round(f.fee * p_gst_percent / 100, 2)) into v_igst from public.placement_fees f where f.placement_id = any (p_placements);
    end if;
  end if;

  insert into public.invoices (number, client_id, issue_date, due_date, gst_percent, taxable, cgst, sgst, igst, total, seller, buyer, actor)
  values (private.next_document_number('JOY', 'public.invoices', p_issue), p_client, p_issue, p_issue + v_days, p_gst_percent,
    v_taxable, v_cgst, v_cgst, v_igst, v_taxable + 2 * v_cgst + v_igst,
    to_jsonb(s) - 'id' - 'gst_percent',
    jsonb_build_object('name', c.name, 'gstin', c.gstin, 'address', c.registered_address), auth.uid())
  returning id into new_id;
  insert into public.invoice_items (invoice_id, placement_id, description, amount, total)
  select new_id, p.id, 'Placement of ' || p.employee_name || ' (' || p.code || '), joined ' || to_char(p.joining_date, 'DD Mon YYYY'), f.fee,
    f.fee + case when p_gst_percent = 0 then 0 when same_state then 2 * round(f.fee * p_gst_percent / 200, 2) else round(f.fee * p_gst_percent / 100, 2) end
  from public.placements p join public.placement_fees f on f.placement_id = p.id
  where p.id = any (p_placements);
  return new_id;
end
$$;

create or replace function private.issue_credit_note(p_invoice uuid, p_placement uuid, p_total numeric, p_reason text, p_settlement text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare room numeric; due numeric; new_id uuid; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform private.billing_guard();
  if coalesce(btrim(p_reason), '') = '' or p_total is null or p_total <= 0 or p_total <> round(p_total, 2)
     or p_settlement is null or p_settlement not in ('reduce_due', 'adjust_future', 'refund') then
    raise exception 'invalid credit note values' using errcode = '23514';
  end if;
  select it.total
         - coalesce((select sum(cn.total) from public.credit_notes cn where cn.invoice_id = i.id and cn.placement_id = p_placement), 0)
    into room
  from public.invoice_items it join public.invoices i on i.id = it.invoice_id
  where it.invoice_id = p_invoice and it.placement_id = p_placement;
  if not found or p_total > room then raise exception 'more than invoiced'; end if;
  select outstanding into due from public.invoice_balances where id = p_invoice;
  if p_settlement = 'reduce_due' and p_total > due then raise exception 'more than outstanding'; end if;
  if p_settlement <> 'reduce_due' and due > 0 then raise exception 'invoice not paid'; end if;
  insert into public.credit_notes (number, invoice_id, placement_id, issue_date, total, reason, settlement, actor)
  values (private.next_document_number('CN', 'public.credit_notes', today), p_invoice, p_placement, today, p_total, btrim(p_reason), p_settlement, auth.uid())
  returning id into new_id;
  return new_id;
end
$$;

