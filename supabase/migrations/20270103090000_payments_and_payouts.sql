-- Ways to pay, payout accounts, statements, and promo codes for the whole site.
-- The note for the owner is docs/payments-and-payouts.md. It only adds, and a
-- site from before it keeps working. TixWix runs in test mode: no money moves.
begin;

-- 1. How a payment was made. The website knows what each id means, and decides
--    what comes of it. A payment from before has none.
alter table public.payment_attempts add column method text check (method ~ '^[a-z]{2,20}_[0-9]{4}$');

create or replace function private.playable_demo_payment(p_booking uuid, p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_checkout(p_booking);
  a public.payment_attempts;
  stamp timestamptz := clock_timestamp();
begin
  select * into a from public.payment_attempts where id = p_attempt and booking_id = b.id;
  if not found then raise exception 'Payment attempt unavailable.' using errcode = 'P0002'; end if;
  if a.state <> 'pending' or a.expires_at <= stamp or not private.checkout_open(b, stamp) then
    raise exception 'This payment is closed. Refresh the page to see how it ended.' using errcode = 'PT409';
  end if;
  return private.attempt_json(a);
end;
$$;

-- Only the buyer, and only while the attempt is open: the function above checks both.
create function private.choose_payment_method(p_booking uuid, p_attempt uuid, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.payment_attempts;
begin
  if p_method is null then raise exception 'Choose how to pay.' using errcode = '22023'; end if;
  perform private.playable_demo_payment(p_booking, p_attempt);
  update public.payment_attempts set method = p_method where id = p_attempt returning * into a;
  return private.attempt_json(a);
end;
$$;

-- 2. Codes of the whole site: they belong to no event. No host sees one, because
--    list_promos and save_promo ask for the codes of an event.
alter table public.promo_campaigns alter column event_id drop not null;
create unique index promo_site_code on public.promo_campaigns(code) where event_id is null;

-- As before, and a code without an event fits every event.
create or replace function private.promo_discount(b public.bookings, c public.promo_campaigns, stamp timestamptz)
returns bigint language plpgsql set search_path = '' as $$
declare
  claimed bigint;
  claimed_by_customer bigint;
  discount bigint;
begin
  if c.id is null or (c.event_id is not null and c.event_id <> b.event_id) or not c.enabled then
    raise exception 'This promo code is unavailable for this event.' using errcode = 'PT422';
  end if;
  if stamp < c.starts_at or stamp >= c.ends_at then
    raise exception 'This promo code is outside its campaign dates.' using errcode = 'PT422';
  end if;
  if b.total_minor < c.minimum_subtotal_minor then
    raise exception 'This reservation does not meet the promo minimum subtotal.' using errcode = 'PT422';
  end if;
  if c.usage_limit is not null or c.per_customer_limit is not null then
    select count(*), count(*) filter (where r.customer_id = b.customer_id)
    into claimed, claimed_by_customer
    from public.promo_redemptions r
    join public.payment_attempts a on a.id = r.attempt_id
    join public.bookings held on held.id = a.booking_id
    where r.campaign_id = c.id and (
      r.state = 'redeemed' or (
        r.state = 'reserved' and a.state = 'pending' and a.expires_at > stamp
        and held.state = 'pending' and held.expires_at > stamp
      )
    );
    if claimed >= c.usage_limit then
      raise exception 'All uses of this promo code have been claimed.' using errcode = 'PT422';
    end if;
    if claimed_by_customer >= c.per_customer_limit then
      raise exception 'You reached the per-customer limit for this promo code.' using errcode = 'PT422';
    end if;
  end if;
  discount := case when c.kind = 'fixed' then c.value else b.total_minor * c.value / 100 end;
  return least(b.total_minor, discount);
end;
$$;

-- As before. The event's own code comes first, then one of the whole site.
create or replace function private.apply_checkout_promo(p_id uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_checkout(p_id);
  c public.promo_campaigns;
  stamp timestamptz := clock_timestamp();
  discount bigint := 0;
begin
  if not private.checkout_open(b, stamp) then
    raise exception 'This reservation can no longer be paid.' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.payment_attempts where booking_id = p_id and state = 'pending') then
    raise exception 'Finish the current payment attempt before changing the promo code.' using errcode = 'PT409';
  end if;
  if p_code is not null then
    select * into c from public.promo_campaigns
    where code = upper(btrim(p_code)) and (event_id = b.event_id or event_id is null)
    order by event_id nulls last limit 1;
    discount := private.promo_discount(b, c, stamp);
  end if;
  if (b.applied_promo_id, b.applied_promo_version) is distinct from (c.id, c.version) then
    update public.bookings set applied_promo_id = c.id, applied_promo_code = c.code,
      applied_promo_version = c.version, discount_minor = discount, points_used = 0, quote_version = quote_version + 1
    where id = p_id;
  end if;
  return private.booking_json(p_id);
end;
$$;

-- 70 percent off everything, until the end of 2027 in Dhaka.
insert into public.promo_campaigns(event_id, code, kind, value, starts_at, ends_at, minimum_subtotal_minor, enabled)
values (null, 'SOSB', 'percent', 70, '2026-12-01 00:00+06', '2028-01-01 00:00+06', 0, true);

-- 3. Where a host wants to be paid. Never more than the last 4 digits.
create table private.payout_accounts (
  host_id uuid primary key references auth.users(id),
  kind text not null check (kind in ('bank', 'wallet')),
  -- A whole number does not belong in a name either.
  holder text not null check (length(holder) between 2 and 100 and holder !~ '([0-9][ -]?){5}'),
  provider text not null check (length(provider) between 2 and 80 and provider !~ '([0-9][ -]?){5}'),
  last4 text not null check (last4 ~ '^[0-9]{4}$'),
  updated_at timestamptz not null default clock_timestamp()
);
revoke all on private.payout_accounts from public, anon, authenticated, service_role;

create function private.payout_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  return jsonb_build_object('account', (
    select to_jsonb(a) - 'host_id' - 'updated_at' from private.payout_accounts a where a.host_id = auth.uid()));
end;
$$;

create function private.save_payout_account(p_kind text, p_holder text, p_provider text, p_last4 text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  insert into private.payout_accounts(host_id, kind, holder, provider, last4)
  values (auth.uid(), p_kind, btrim(p_holder), btrim(p_provider), p_last4)
  on conflict (host_id) do update set kind = excluded.kind, holder = excluded.holder,
    provider = excluded.provider, last4 = excluded.last4, updated_at = clock_timestamp();
  return private.payout_account();
end;
$$;

-- 4. A payout keeps the account it was asked for with. Older ones have none.
alter table private.payouts add column account jsonb check (jsonb_typeof(account) = 'object');

create function private.copy_payout_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.account := (
    select to_jsonb(a) - 'host_id' - 'updated_at' from private.payout_accounts a where a.host_id = new.host_id);
  return new;
end;
$$;
create trigger copy_payout_account before insert on private.payouts
  for each row execute function private.copy_payout_account();

create or replace function private.payout_document(p private.payouts) returns jsonb
language sql stable set search_path = '' as $$
  select private.earning_figures(p.sales_minor, p.refunds_minor, p.fee_minor) || jsonb_build_object(
    'id', p.id, 'state', p.state, 'fee_percent', p.fee_percent, 'requested_at', p.requested_at,
    'decided_at', p.decided_at, 'reference', p.reference, 'note', p.note, 'account', p.account)
$$;

-- The same request as before, for the amount that the host saw and with an account.
create function private.request_payout_to_account(p_amount bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  made jsonb;
begin
  if private.payout_account()->>'account' is null then
    raise exception 'Add a payout account first.' using errcode = 'PT409';
  end if;
  made := private.request_payout();
  if (made->>'amount_minor')::bigint is distinct from p_amount then
    raise exception 'The amount has changed. Look at it again before you request it.' using errcode = 'PT409';
  end if;
  return made;
end;
$$;

-- One payout, for its host and for administrators. The statement adds up what it
-- is made of, and names no buyer. A rejected payout has given its rows up.
create function private.payout_details(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p private.payouts;
  host boolean := private.approved_host();
  admin boolean := public.has_role('admin');
begin
  if auth.uid() is null or not (host or admin) then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  select * into p from private.payouts where id = p_id and (admin or host_id = auth.uid());
  if not found then raise exception 'Payout unavailable.' using errcode = 'P0002'; end if;
  return private.settlement_document(p) || jsonb_build_object('statement', case when p.state <> 'rejected' then (
    select coalesce(jsonb_agg(to_jsonb(line) order by line.starts_at, line.event_title, line.session_id), '[]'::jsonb) from (
      select s.id as session_id, e.title as event_title, s.starts_at,
        count(*) filter (where r.kind = 'sale') as tickets,
        coalesce(sum(r.amount_minor) filter (where r.kind = 'sale'), 0) as sales_minor,
        -coalesce(sum(r.amount_minor) filter (where r.kind = 'refund'), 0) as refunds_minor
      from private.payout_rows r join public.tickets t on t.id = r.ticket_id
      join public.booking_items i on i.id = t.item_id join public.bookings b on b.id = i.booking_id
      join public.event_sessions s on s.id = b.session_id join public.events e on e.id = b.event_id
      where r.payout_id = p.id group by s.id, e.id
    ) line) end);
end;
$$;

-- What waits, what was paid this month in Dhaka, and all fees of paid payouts.
create function private.settlement_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
    'waiting', count(*) filter (where state = 'requested'),
    'waiting_minor', coalesce(sum(amount_minor) filter (where state = 'requested'), 0),
    'paid_this_month_minor', coalesce(sum(amount_minor) filter (where state = 'approved'
      and decided_at >= date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka'), 0),
    'fees_minor', coalesce(sum(fee_minor) filter (where state = 'approved'), 0)
  ) from private.payouts);
end;
$$;

create function public.choose_payment_method(p_booking uuid, p_attempt uuid, p_method text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.choose_payment_method(p_booking, p_attempt, p_method) $$;
create function public.payout_account() returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.payout_account() $$;
create function public.save_payout_account(p_kind text, p_holder text, p_provider text, p_last4 text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.save_payout_account(p_kind, p_holder, p_provider, p_last4) $$;
create function public.request_payout_to_account(p_amount bigint) returns jsonb
language sql security invoker set search_path = '' as $$ select private.request_payout_to_account(p_amount) $$;
create function public.payout_details(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.payout_details(p_id) $$;
create function public.settlement_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.settlement_summary() $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.copy_payout_account(),
  private.choose_payment_method(uuid, uuid, text), public.choose_payment_method(uuid, uuid, text),
  private.payout_account(), public.payout_account(),
  private.save_payout_account(text, text, text, text), public.save_payout_account(text, text, text, text),
  private.request_payout_to_account(bigint), public.request_payout_to_account(bigint),
  private.payout_details(uuid), public.payout_details(uuid),
  private.settlement_summary(), public.settlement_summary()
from public, anon, authenticated, service_role;
grant execute on function
  private.choose_payment_method(uuid, uuid, text), public.choose_payment_method(uuid, uuid, text),
  private.payout_account(), public.payout_account(),
  private.save_payout_account(text, text, text, text), public.save_payout_account(text, text, text, text),
  private.request_payout_to_account(bigint), public.request_payout_to_account(bigint),
  private.payout_details(uuid), public.payout_details(uuid),
  private.settlement_summary(), public.settlement_summary()
to authenticated;

commit;
