-- Billing: invoices, receipts and credit notes. Separate from the revenue ledger, which none of this touches.
alter table public.clients add column invoice_on text not null default 'joining' check (invoice_on in ('joining', 'completion'));

create table public.billing_settings (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check (btrim(legal_name) <> ''),
  address text not null check (btrim(address) <> ''),
  gstin text,
  state_code text not null check (state_code ~ '^[0-9]{2}$'),
  bank_details text,
  gst_percent numeric(5,2) not null default 18 check (gst_percent >= 0 and gst_percent <= 100)
);
create unique index billing_settings_one_row on public.billing_settings ((true));

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique check (length(number) <= 16),
  client_id uuid not null references public.clients (id),
  issue_date date not null,
  due_date date not null,
  gst_percent numeric(5,2) not null check (gst_percent >= 0 and gst_percent <= 100),
  taxable numeric(12,2) not null,
  cgst numeric(12,2) not null,
  sgst numeric(12,2) not null,
  igst numeric(12,2) not null,
  total numeric(12,2) not null,
  -- As they stood on the day of issue, so a later edit cannot change a printed invoice.
  seller jsonb not null,
  buyer jsonb not null,
  actor uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index invoices_client_idx on public.invoices (client_id);
create index invoices_actor_idx on public.invoices (actor);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id),
  placement_id uuid not null references public.placements (id),
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  unique (invoice_id, placement_id)
);
create index invoice_items_placement_idx on public.invoice_items (placement_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id),
  received_on date not null,
  amount numeric(12,2) not null,
  tds numeric(12,2) not null,
  reference text,
  reverses_id uuid unique references public.receipts (id),
  request_id uuid unique,
  actor uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index receipts_invoice_idx on public.receipts (invoice_id);
create index receipts_actor_idx on public.receipts (actor);

create table public.credit_notes (
  id uuid primary key default gen_random_uuid(),
  number text not null unique check (length(number) <= 16),
  invoice_id uuid not null references public.invoices (id),
  placement_id uuid not null references public.placements (id),
  issue_date date not null,
  total numeric(12,2) not null check (total > 0),
  reason text not null check (btrim(reason) <> ''),
  settlement text not null check (settlement in ('reduce_due', 'adjust_future', 'refund')),
  actor uuid not null references public.profiles (id),
  at timestamptz not null default now()
);
create index credit_notes_invoice_idx on public.credit_notes (invoice_id);
create index credit_notes_placement_idx on public.credit_notes (placement_id);
create index credit_notes_actor_idx on public.credit_notes (actor);

create trigger audit after insert or update or delete on public.billing_settings for each row execute function private.audit();
create trigger audit after insert or update or delete on public.invoices for each row execute function private.audit();
create trigger audit after insert or update or delete on public.invoice_items for each row execute function private.audit();
create trigger audit after insert or update or delete on public.receipts for each row execute function private.audit();
create trigger audit after insert or update or delete on public.credit_notes for each row execute function private.audit();

alter table public.billing_settings enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.receipts enable row level security;
alter table public.credit_notes enable row level security;
revoke all on public.billing_settings, public.invoices, public.invoice_items, public.receipts, public.credit_notes from anon, authenticated;
grant select on public.invoices, public.invoice_items, public.receipts, public.credit_notes to authenticated;
grant select, insert, update on public.billing_settings to authenticated;

create policy billing_settings_select on public.billing_settings for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'accounts'));
create policy billing_settings_insert on public.billing_settings for insert to authenticated
  with check ((select private.my_role()) = 'super_admin');
create policy billing_settings_update on public.billing_settings for update to authenticated
  using ((select private.my_role()) = 'super_admin') with check ((select private.my_role()) = 'super_admin');
create policy invoices_select on public.invoices for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'accounts'));
create policy invoice_items_select on public.invoice_items for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'accounts'));
create policy receipts_select on public.receipts for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'accounts'));
create policy credit_notes_select on public.credit_notes for select to authenticated using (
  (select private.my_role()) in ('super_admin', 'management', 'accounts'));

create view public.invoice_balances with (security_invoker = true) as
select i.id, i.number, i.client_id, i.issue_date, i.due_date, i.total, b.paid, b.tds, b.credited, b.outstanding,
  case
    when b.outstanding <= 0 and b.paid + b.tds = 0 then 'credited'
    when b.outstanding <= 0 then 'paid'
    when i.due_date < (now() at time zone 'Asia/Kolkata')::date then 'overdue'
    when b.paid + b.tds > 0 then 'part_paid'
    else 'unpaid'
  end as status
from public.invoices i
cross join lateral (
  select r.paid, r.tds, c.credited, i.total - r.paid - r.tds - c.credited as outstanding
  from (select coalesce(sum(amount), 0) as paid, coalesce(sum(tds), 0) as tds from public.receipts where invoice_id = i.id) r,
       (select coalesce(sum(total), 0) as credited from public.credit_notes where invoice_id = i.id and settlement = 'reduce_due') c
) b;
revoke all on public.invoice_balances from anon, authenticated;
grant select on public.invoice_balances to authenticated;

-- 'JOY/26-27/0001' style numbers, consecutive within an Indian financial year. Caller holds the billing lock.
create function private.next_document_number(p_prefix text, p_table regclass, p_on date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  y int := extract(year from p_on)::int - case when extract(month from p_on) < 4 then 1 else 0 end;
  stem text := p_prefix || '/' || lpad((y % 100)::text, 2, '0') || '-' || lpad(((y + 1) % 100)::text, 2, '0') || '/';
  n int;
begin
  execute format('select coalesce(max(split_part(number, ''/'', 3)::int), 0) + 1 from %s where starts_with(number, $1)', p_table) into n using stem;
  return stem || lpad(n::text, greatest(4, length(n::text)), '0');
end
$$;
revoke execute on function private.next_document_number(text, regclass, date) from public, anon, authenticated;

create function private.billing_guard() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(private.my_role()::text, '') not in ('super_admin', 'accounts') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- One billing write at a time: keeps numbering gapless and balance checks honest.
  perform pg_advisory_xact_lock(hashtext('joy_hire_billing'));
end
$$;
revoke execute on function private.billing_guard() from public, anon, authenticated;

create function private.issue_invoice(p_client uuid, p_placements uuid[], p_issue date, p_gst_percent numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s public.billing_settings; c public.clients;
  v_taxable numeric; v_days int; n int; same_state boolean;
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

  select count(*), sum(f.fee), min(coalesce(a.credit_days, 30)) into n, v_taxable, v_days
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
            < round(it.amount * (100 + i.gst_percent) / 100, 2));
  if n <> cardinality(p_placements) then raise exception 'not billable'; end if;

  same_state := left(c.gstin, 2) = s.state_code;
  if p_gst_percent > 0 then
    if same_state then v_cgst := round(v_taxable * p_gst_percent / 200, 2);
    else v_igst := round(v_taxable * p_gst_percent / 100, 2);
    end if;
  end if;

  insert into public.invoices (number, client_id, issue_date, due_date, gst_percent, taxable, cgst, sgst, igst, total, seller, buyer, actor)
  values (private.next_document_number('JOY', 'public.invoices', p_issue), p_client, p_issue, p_issue + v_days, p_gst_percent,
    v_taxable, v_cgst, v_cgst, v_igst, v_taxable + 2 * v_cgst + v_igst,
    to_jsonb(s) - 'id' - 'gst_percent',
    jsonb_build_object('name', c.name, 'gstin', c.gstin, 'address', c.registered_address), auth.uid())
  returning id into new_id;
  insert into public.invoice_items (invoice_id, placement_id, description, amount)
  select new_id, p.id, 'Placement of ' || p.employee_name || ' (' || p.code || '), joined ' || to_char(p.joining_date, 'DD Mon YYYY'), f.fee
  from public.placements p join public.placement_fees f on f.placement_id = p.id
  where p.id = any (p_placements);
  return new_id;
end
$$;

create function private.record_receipt(p_invoice uuid, p_on date, p_amount numeric, p_tds numeric, p_reference text, p_request uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare due numeric; new_id uuid;
begin
  perform private.billing_guard();
  if exists (select 1 from public.receipts where request_id = p_request) then
    raise exception 'already recorded' using errcode = '23505';
  end if;
  if p_on is null or p_on > (now() at time zone 'Asia/Kolkata')::date or p_request is null
     or p_amount is null or p_tds is null or p_amount < 0 or p_tds < 0 or p_amount + p_tds <= 0
     or p_amount <> round(p_amount, 2) or p_tds <> round(p_tds, 2) then
    raise exception 'invalid receipt values' using errcode = '23514';
  end if;
  select outstanding into due from public.invoice_balances where id = p_invoice;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_amount + p_tds > due then raise exception 'more than outstanding'; end if;
  insert into public.receipts (invoice_id, received_on, amount, tds, reference, request_id, actor)
  values (p_invoice, p_on, p_amount, p_tds, nullif(btrim(p_reference), ''), p_request, auth.uid())
  returning id into new_id;
  return new_id;
end
$$;

create function private.reverse_receipt(p_receipt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.receipts;
begin
  perform private.billing_guard();
  select * into r from public.receipts where id = p_receipt;
  if not found or r.reverses_id is not null then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.receipts (invoice_id, received_on, amount, tds, reference, reverses_id, actor)
  values (r.invoice_id, (now() at time zone 'Asia/Kolkata')::date, -r.amount, -r.tds, r.reference, r.id, auth.uid());
end
$$;

create function private.issue_credit_note(p_invoice uuid, p_placement uuid, p_total numeric, p_reason text, p_settlement text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare room numeric; due numeric; new_id uuid; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform private.billing_guard();
  if coalesce(btrim(p_reason), '') = '' or p_total is null or p_total <= 0 or p_total <> round(p_total, 2)
     or p_settlement is null or p_settlement not in ('reduce_due', 'adjust_future', 'refund') then
    raise exception 'invalid credit note values' using errcode = '23514';
  end if;
  select round(it.amount * (100 + i.gst_percent) / 100, 2)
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

create function public.issue_invoice(p_client uuid, p_placements uuid[], p_issue date, p_gst_percent numeric) returns uuid
language sql security invoker set search_path = '' as $$ select private.issue_invoice(p_client, p_placements, p_issue, p_gst_percent) $$;
create function public.record_receipt(p_invoice uuid, p_on date, p_amount numeric, p_tds numeric, p_reference text, p_request uuid) returns uuid
language sql security invoker set search_path = '' as $$ select private.record_receipt(p_invoice, p_on, p_amount, p_tds, p_reference, p_request) $$;
create function public.reverse_receipt(p_receipt uuid) returns void
language sql security invoker set search_path = '' as $$ select private.reverse_receipt(p_receipt) $$;
create function public.issue_credit_note(p_invoice uuid, p_placement uuid, p_total numeric, p_reason text, p_settlement text) returns uuid
language sql security invoker set search_path = '' as $$ select private.issue_credit_note(p_invoice, p_placement, p_total, p_reason, p_settlement) $$;

revoke execute on function
  private.issue_invoice(uuid, uuid[], date, numeric), public.issue_invoice(uuid, uuid[], date, numeric),
  private.record_receipt(uuid, date, numeric, numeric, text, uuid), public.record_receipt(uuid, date, numeric, numeric, text, uuid),
  private.reverse_receipt(uuid), public.reverse_receipt(uuid),
  private.issue_credit_note(uuid, uuid, numeric, text, text), public.issue_credit_note(uuid, uuid, numeric, text, text)
from public, anon;
grant execute on function
  private.issue_invoice(uuid, uuid[], date, numeric), public.issue_invoice(uuid, uuid[], date, numeric),
  private.record_receipt(uuid, date, numeric, numeric, text, uuid), public.record_receipt(uuid, date, numeric, numeric, text, uuid),
  private.reverse_receipt(uuid), public.reverse_receipt(uuid),
  private.issue_credit_note(uuid, uuid, numeric, text, text), public.issue_credit_note(uuid, uuid, numeric, text, text)
to authenticated;
