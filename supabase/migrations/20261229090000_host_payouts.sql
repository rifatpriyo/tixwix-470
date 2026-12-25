-- F25: what a host has earned, and payouts of it. The note for the owner is
-- docs/host-payouts.md. It only adds. These are records: no money moves.
begin;

-- The platform's part of sales minus refunds. This is the one place that says
-- it. A payout keeps the percentage it was made with.
create function private.platform_fee_percent() returns integer
language sql immutable set search_path = '' as $$ select 5 $$;

create table private.payouts (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id),
  state text not null default 'requested' check (state in ('requested', 'approved', 'rejected')),
  sales_minor bigint not null check (sales_minor >= 0),
  refunds_minor bigint not null check (refunds_minor >= 0),
  fee_percent integer not null check (fee_percent between 0 and 100),
  fee_minor bigint not null,
  amount_minor bigint not null check (amount_minor > 0),
  requested_at timestamptz not null default clock_timestamp(),
  decided_by uuid references auth.users(id) check (decided_by <> host_id),
  decided_at timestamptz,
  -- Where the payment can be found, for an approved one.
  reference text check (length(reference) between 1 and 100),
  -- Why it was rejected.
  note text check (length(note) between 1 and 500),
  check (amount_minor = sales_minor - refunds_minor - fee_minor),
  check ((state = 'requested') = (decided_at is null) and (state = 'requested') = (decided_by is null)),
  check ((state = 'approved') = (reference is not null) and (state = 'rejected') = (note is not null))
);
create index payouts_host on private.payouts(host_id, requested_at desc);
create index payouts_state on private.payouts(state, requested_at);

-- What a payout is made of. The key lets a sale, or a refund, of a ticket be in
-- one payout only. A rejected payout gives its rows up.
create table private.payout_rows (
  ticket_id uuid not null references public.tickets(id),
  kind text not null check (kind in ('sale', 'refund')),
  payout_id uuid not null references private.payouts(id),
  amount_minor bigint not null,
  primary key (ticket_id, kind)
);
create index payout_rows_payout on private.payout_rows(payout_id);
revoke all on private.payouts, private.payout_rows from public, anon, authenticated, service_role;

create function private.keep_decided_payout() returns trigger
language plpgsql set search_path = '' as $$
declare
  payout uuid;
begin
  if tg_op = 'INSERT' then payout := new.payout_id;
  elsif tg_table_name = 'payouts' then payout := old.id;
  else payout := old.payout_id; end if;
  if exists (select 1 from private.payouts where id = payout and state <> 'requested') then
    raise exception 'A decided payout never changes.' using errcode = 'PT409';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger keep_decided_payout before update or delete on private.payouts
  for each row execute function private.keep_decided_payout();
create trigger keep_decided_payout before insert or update or delete on private.payout_rows
  for each row execute function private.keep_decided_payout();

-- Every sale and refund of a host that is in no payout yet, and where it stands:
--   payable   the session is over and nothing is in progress
--   waiting   the session is not over, or a refund of the ticket is in progress
--   canceled  the session was canceled, so its money goes back to the buyers
-- A refund goes with its sale. When that is in a payout already, it is due now.
create function private.open_earnings(p_host uuid, p_now timestamptz)
returns table (ticket_id uuid, kind text, amount_minor bigint, place text)
language sql stable set search_path = '' as $$
  select m.ticket_id, m.kind, m.amount_minor, case
    when m.kind = 'refund' and exists (
      select 1 from private.payout_rows sold where sold.ticket_id = m.ticket_id and sold.kind = 'sale') then 'payable'
    when s.canceled_at is not null then 'canceled'
    when s.starts_at is null or coalesce(s.ends_at, s.starts_at) > p_now or exists (
      select 1 from private.refund_items ri join private.refunds r on r.id = ri.refund_id
      where ri.ticket_id = m.ticket_id and r.state in ('processing', 'uncertain')) then 'waiting'
    else 'payable' end
  from private.report_movements(p_host, null, null, '-infinity', 'infinity') m
  join public.event_sessions s on s.id = m.session_id
  where m.kind in ('sale', 'refund') and not exists (
    select 1 from private.payout_rows taken where taken.ticket_id = m.ticket_id and taken.kind = m.kind)
$$;

-- Sales, refunds, the fee and what is left. Half a paisa of the fee is rounded up.
create function private.earning_figures(p_sales numeric, p_refunds numeric, p_fee numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('sales_minor', p_sales, 'refunds_minor', p_refunds, 'fee_minor', p_fee,
    'amount_minor', p_sales - p_refunds - p_fee)
$$;
create function private.platform_fee(p_net numeric) returns numeric
language sql immutable set search_path = '' as $$
  select round(p_net * private.platform_fee_percent() / 100)
$$;

create function private.payout_document(p private.payouts) returns jsonb
language sql stable set search_path = '' as $$
  select private.earning_figures(p.sales_minor, p.refunds_minor, p.fee_minor) || jsonb_build_object(
    'id', p.id, 'state', p.state, 'fee_percent', p.fee_percent, 'requested_at', p.requested_at,
    'decided_at', p.decided_at, 'reference', p.reference, 'note', p.note)
$$;

-- Stable, so that every part of the answer is about the same moment.
create function private.host_earnings(p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  return (
    with places as materialized (
      select names.place, coalesce(sum(o.amount_minor) filter (where o.kind = 'sale'), 0) as sales,
        -coalesce(sum(o.amount_minor) filter (where o.kind = 'refund'), 0) as refunds
      from unnest(array['payable', 'waiting', 'canceled']) names(place)
      left join private.open_earnings(auth.uid(), now()) o on o.place = names.place
      group by names.place
    ), figures as materialized (
      select place, sales, refunds, private.platform_fee(sales - refunds) as fee from places
      union all
      select state, sum(sales_minor), sum(refunds_minor), sum(fee_minor) from private.payouts
      where host_id = auth.uid() and state <> 'rejected' group by state
    )
    select jsonb_build_object('fee_percent', private.platform_fee_percent(),
      -- The parts below add up to this, to the paisa.
      'totals', private.earning_figures(sum(sales), sum(refunds), sum(fee)),
      'parts', jsonb_build_object('requested', private.earning_figures(0, 0, 0), 'approved', private.earning_figures(0, 0, 0))
        || jsonb_object_agg(place, private.earning_figures(sales, refunds, fee)))
    from figures
  ) || jsonb_build_object('payouts', coalesce((
    select jsonb_agg(private.payout_document(page.p) order by (page.p).requested_at desc, (page.p).id) from (
      select p from private.payouts p where p.host_id = auth.uid()
      order by p.requested_at desc, p.id limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
    ) page), '[]'::jsonb));
end;
$$;

create function private.request_payout() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p private.payouts;
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  -- One request of a host at a time. The next statement then sees what the one
  -- before it took.
  perform 1 from public.host_profiles where user_id = auth.uid() for no key update;
  -- One statement, so that the sums are about exactly the rows that are kept.
  with due as materialized (
    select o.ticket_id, o.kind, o.amount_minor from private.open_earnings(auth.uid(), clock_timestamp()) o
    where o.place = 'payable'
  ), sums as (
    select coalesce(sum(amount_minor) filter (where kind = 'sale'), 0) as sales,
      -coalesce(sum(amount_minor) filter (where kind = 'refund'), 0) as refunds from due
  ), made as (
    insert into private.payouts(host_id, sales_minor, refunds_minor, fee_percent, fee_minor, amount_minor)
    select auth.uid(), sales, refunds, private.platform_fee_percent(), private.platform_fee(sales - refunds),
      sales - refunds - private.platform_fee(sales - refunds)
    from sums where sales - refunds - private.platform_fee(sales - refunds) > 0
    returning *
  ), kept as (
    insert into private.payout_rows(ticket_id, kind, payout_id, amount_minor)
    select due.ticket_id, due.kind, made.id, due.amount_minor from due cross join made
  )
  select * into p from made;
  if p.id is null then
    raise exception 'There is nothing to pay out right now.' using errcode = 'PT409';
  end if;
  return private.payout_document(p);
end;
$$;

create function private.settlement_document(p private.payouts) returns jsonb
language sql stable set search_path = '' as $$
  select private.payout_document(p) || jsonb_build_object('own', p.host_id = auth.uid(),
    'organizer_name', (select h.organizer_name from public.host_profiles h where h.user_id = p.host_id))
$$;

-- 'requested': the longest wait first. 'decided': the latest decision first.
create function private.settlement_queue(p_list text, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(private.settlement_document(page.p) order by page.place) from (
    select p, row_number() over (order by p.decided_at desc nulls last, p.requested_at, p.id) as place
    from private.payouts p where (p.state = 'requested') = (p_list is distinct from 'decided')
    order by place limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
  ) page), '[]'::jsonb);
end;
$$;

-- p_words is the payment reference for 'approve', and the note for 'reject'.
create function private.decide_payout(p_id uuid, p_action text, p_words text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p private.payouts;
  words text := btrim(coalesce(p_words, ''), E' \t\r\n');
begin
  perform private.require_admin();
  if p_action is null or p_action not in ('approve', 'reject')
    or length(words) not between 1 and (case p_action when 'approve' then 100 else 500 end) then
    raise exception 'Approve with a payment reference, or reject with a note.' using errcode = '22023';
  end if;
  select * into p from private.payouts where id = p_id for update;
  if not found then raise exception 'Payout unavailable.' using errcode = 'P0002'; end if;
  if p.host_id = auth.uid() then
    raise exception 'Another administrator has to decide on your own payout.' using errcode = 'PT409';
  end if;
  if p.state <> 'requested' then
    raise exception 'This payout has already been decided.' using errcode = 'PT409';
  end if;
  if p_action = 'reject' then delete from private.payout_rows where payout_id = p.id; end if;
  update private.payouts set decided_by = auth.uid(), decided_at = clock_timestamp(),
    state = case p_action when 'approve' then 'approved' else 'rejected' end,
    reference = case p_action when 'approve' then words end, note = case p_action when 'reject' then words end
  where id = p.id returning * into p;
  return private.settlement_document(p);
end;
$$;

create function public.platform_fee_percent() returns integer
language sql stable security invoker set search_path = '' as $$ select private.platform_fee_percent() $$;
create function public.host_earnings(p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.host_earnings(p_page) $$;
create function public.request_payout() returns jsonb
language sql security invoker set search_path = '' as $$ select private.request_payout() $$;
create function public.settlement_queue(p_list text, p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.settlement_queue(p_list, p_page) $$;
create function public.decide_payout(p_id uuid, p_action text, p_words text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.decide_payout(p_id, p_action, p_words) $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.platform_fee_percent(), public.platform_fee_percent(), private.platform_fee(numeric),
  private.earning_figures(numeric, numeric, numeric), private.open_earnings(uuid, timestamptz),
  private.payout_document(private.payouts), private.settlement_document(private.payouts), private.keep_decided_payout(),
  private.host_earnings(integer), public.host_earnings(integer), private.request_payout(), public.request_payout(),
  private.settlement_queue(text, integer), public.settlement_queue(text, integer),
  private.decide_payout(uuid, text, text), public.decide_payout(uuid, text, text)
from public, anon, authenticated, service_role;
grant execute on function
  private.platform_fee_percent(), public.platform_fee_percent(),
  private.host_earnings(integer), public.host_earnings(integer), private.request_payout(), public.request_payout(),
  private.settlement_queue(text, integer), public.settlement_queue(text, integer),
  private.decide_payout(uuid, text, text), public.decide_payout(uuid, text, text)
to authenticated;

commit;
