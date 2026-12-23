-- F20: a customer gives a ticket to somebody else, who accepts or declines it.
-- Additive. A ticket stays in the booking that paid for it, so refunds and
-- receipts keep working. holder_id says who uses the ticket now.
begin;

-- Empty means: the buyer has it.
alter table public.tickets add column holder_id uuid references auth.users(id);
create index tickets_holder on public.tickets(holder_id) where holder_id is not null;

-- How long an offer waits for an answer. It never outlives the start of the session.
alter table private.post_purchase_settings
  add column transfer_hours integer not null default 48 check (transfer_hours between 1 and 720);

create table private.ticket_transfers (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id),
  from_id uuid not null references auth.users(id),
  -- An offer is for whoever has confirmed this address, now or later.
  to_email text not null check (to_email = lower(btrim(to_email)) and length(to_email) between 3 and 254),
  -- Who answered it.
  to_id uuid references auth.users(id),
  state text not null default 'pending'
    check (state in ('pending', 'accepted', 'declined', 'canceled', 'expired', 'closed')),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  decided_at timestamptz,
  -- The code that stopped working, so that the door can say why.
  retired_code text unique,
  check ((state = 'pending') = (decided_at is null)),
  check ((state in ('accepted', 'declined')) = (to_id is not null)),
  check ((state = 'accepted') = (retired_code is not null))
);
create unique index one_pending_transfer on private.ticket_transfers(ticket_id) where state = 'pending';
create index ticket_transfers_recent on private.ticket_transfers(ticket_id, created_at desc);
create index ticket_transfers_waiting on private.ticket_transfers(to_email) where state = 'pending';
revoke all on private.ticket_transfers from public, anon, authenticated, service_role;

-- ---- Notices ----

alter table private.notification_jobs drop constraint notification_jobs_kind_check;
alter table private.notification_jobs
  add constraint notification_jobs_kind_check check (kind in
    ('purchase', 'reminder', 'cancellation', 'reschedule', 'refund', 'offer', 'offer_closed', 'transfer')),
  add column ticket_id uuid references public.tickets(id),
  add column transfer_id uuid references private.ticket_transfers(id);

-- Beside enqueue_notice, not instead of it: a second version of that name with
-- one more optional argument would make every existing call ambiguous.
create function private.enqueue_ticket_notice(
  p_recipient uuid, b public.bookings, p_occurrence text, p_kind text, p_ticket uuid, p_transfer uuid,
  p_revision integer, p_title text, p_message text, p_at timestamptz
) returns void language sql set search_path = '' as $$
  insert into private.notification_jobs
    (recipient, event_id, session_id, occurrence, kind, ticket_id, transfer_id, revision, title, message, run_at)
  values (p_recipient, b.event_id, b.session_id, p_occurrence, p_kind, p_ticket, p_transfer, p_revision, p_title, p_message, p_at)
  on conflict (recipient, occurrence, kind, channel) do nothing
$$;

-- ---- Who may use or pass on a ticket ----

-- The buyer's answer to a new date is about the tickets the buyer still has. A
-- ticket that was passed on follows the session without a question.
create function private.ticket_usable(b public.bookings, s public.event_sessions, t public.tickets) returns boolean
language sql stable set search_path = '' as $$
  select t.status = 'valid' and s.canceled_at is null and (t.holder_id is not null or not exists (
    select 1 from private.schedule_decisions d
    where d.booking_id = b.id and d.state in ('pending', 'declined')
  ))
$$;

-- Reminds whoever has the ticket now. A buyer's reminder is about the booking, as
-- before, and a holder's about the session, however many of its tickets they hold.
-- One whose time came while they had no ticket was dropped: a ticket that comes
-- back wakes it.
create function private.remind_ticket_holder(t public.tickets, b public.bookings, s public.event_sessions)
returns void language plpgsql set search_path = '' as $$
begin
  if s.starts_at <= clock_timestamp() or not private.ticket_usable(b, s, t) then return; end if;
  if t.holder_id is null then
    perform private.enqueue_reminder(b, s);
  else
    perform private.enqueue_ticket_notice(t.holder_id, b, 'held:' || s.id || ':' || s.operational_revision, 'reminder',
      t.id, null, s.operational_revision, 'Attendance reminder', coalesce(b.confirmed_event_title, 'Your session') || ' is coming up.',
      s.starts_at - make_interval(hours => settings.reminder_hours))
    from private.post_purchase_settings settings;
  end if;
  update private.notification_jobs set state = 'queued', completed_at = null
  where recipient = coalesce(t.holder_id, b.customer_id) and kind = 'reminder' and state = 'suppressed'
    and occurrence = case when t.holder_id is null then b.id::text else 'held:' || s.id end || ':' || s.operational_revision;
end;
$$;

create function private.confirmed_email() returns text
language sql stable set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null
$$;

-- Why a ticket cannot change hands now, in words for the person who has it.
create function private.transfer_refusal(
  t public.tickets, b public.bookings, s public.event_sessions, p_now timestamptz
) returns text language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.ticket_check_ins ci where ci.ticket_id = t.id) then 'This ticket has been used.'
    when t.status = 'refund_pending' then 'A refund for this ticket is in progress.'
    when t.status = 'canceled' then 'This ticket was canceled.'
    when s.canceled_at is not null then 'The organizer canceled this session.'
    when s.starts_at is null or s.starts_at <= p_now then 'This session has started.'
    when not private.ticket_usable(b, s, t) then 'This ticket is on hold because the date changed.'
  end
$$;

-- ---- What the buyer, the holder and the door see ----

-- The code is only for the person who has the ticket. The booking is only for the buyer.
create function private.ticket_document(t public.tickets) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'booking_id', case when b.customer_id = auth.uid() then b.id end, 'event_id', b.event_id,
    'event_title', b.confirmed_event_title, 'venue_name', b.confirmed_venue,
    'starts_at', coalesce(s.starts_at, b.confirmed_starts_at), 'session_id', b.session_id, 'label', i.label,
    'category_name', i.category_name, 'is_numbered', i.seat_id is not null,
    'admission_number', t.admission_number,
    'code', case when who.holds and access.usable then t.code else '' end,
    'status', case when t.status = 'canceled' or s.canceled_at is not null then 'canceled'
      when t.status = 'refund_pending' then 'refund_pending'
      when not who.holds then 'passed_on'
      when not access.usable then 'schedule_hold' else t.status end,
    'checked_in_at', case when who.holds then ci.checked_in_at end,
    'transfer', jsonb_build_object(
      'refusal', case when who.holds then private.transfer_refusal(t, b, s, clock_timestamp()) end,
      'offer', case when who.holds then (
        select jsonb_build_object('id', x.id, 'to_email', x.to_email, 'expires_at', x.expires_at)
        from private.ticket_transfers x
        where x.ticket_id = t.id and x.state = 'pending' and x.expires_at > clock_timestamp()) end,
      -- The address that this person typed. Where the ticket went later is not theirs to know.
      'passed_to', case when not who.holds then (
        select x.to_email from private.ticket_transfers x
        where x.ticket_id = t.id and x.from_id = auth.uid() and x.state = 'accepted'
        order by x.decided_at desc limit 1) end,
      'received_from', case when t.holder_id = auth.uid() then (
        select nullif(p.display_name, '') from private.ticket_transfers x
        join public.profiles p on p.id = x.from_id
        where x.ticket_id = t.id and x.to_id = auth.uid() and x.state = 'accepted'
        order by x.decided_at desc limit 1) end)
  )
  from public.booking_items i
  join public.bookings b on b.id = i.booking_id join public.event_sessions s on s.id = b.session_id
  cross join lateral (select private.ticket_usable(b, s, t) as usable) access
  cross join lateral (select coalesce(t.holder_id, b.customer_id) = auth.uid() as holds) who
  left join public.ticket_check_ins ci on ci.ticket_id = t.id
  where i.id = t.item_id
$$;

create or replace function private.ticket_details(p_booking uuid, p_ticket uuid)
returns setof jsonb language sql stable set search_path = '' as $$
  select private.ticket_document(t)
  from public.tickets t join public.booking_items i on i.id = t.item_id
  join public.bookings b on b.id = i.booking_id
  where b.state = 'confirmed' and (b.customer_id = auth.uid() or t.holder_id = auth.uid())
    and (p_booking is null or b.id = p_booking) and (p_ticket is null or t.id = p_ticket)
  order by i.label, i.id, t.admission_number;
$$;

-- As in 20261223090000. It also says when a code was replaced because the ticket was passed on.
create or replace function private.check_in_ticket(p_event uuid, p_session uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  credential text := upper(regexp_replace(coalesce(p_code, ''), '[[:space:]-]', '', 'g'));
  ticket record;
  checked timestamptz;
begin
  perform private.managed_event(p_event);
  perform 1 from public.events where id = p_event for update;
  if not exists (select 1 from public.event_sessions where id = p_session and event_id = p_event) then
    raise exception 'Session unavailable.' using errcode = 'P0002';
  end if;
  if credential !~ '^[0-9A-F]{32}$' then return jsonb_build_object('status', 'invalid'); end if;
  select t.id, b.session_id, private.ticket_usable(b, s, t) as usable,
    jsonb_build_object('label', i.label, 'category_name', i.category_name) as whereto into ticket
  from public.tickets t join public.booking_items i on i.id = t.item_id
  join public.bookings b on b.id = i.booking_id join public.event_sessions s on s.id = b.session_id
  where t.code = credential and b.event_id = p_event and b.state = 'confirmed';
  if not found and exists (
    select 1 from private.ticket_transfers x join public.tickets t on t.id = x.ticket_id
    join public.booking_items i on i.id = t.item_id join public.bookings b on b.id = i.booking_id
    where x.retired_code = credential and b.event_id = p_event
  ) then return jsonb_build_object('status', 'invalid', 'reason', 'transferred'); end if;
  if ticket.id is null or not ticket.usable then return jsonb_build_object('status', 'invalid'); end if;
  if ticket.session_id <> p_session then return jsonb_build_object('status', 'wrong_session'); end if;

  insert into public.ticket_check_ins(ticket_id, session_id, operator_id)
  values (ticket.id, p_session, auth.uid()) on conflict (ticket_id) do nothing returning checked_in_at into checked;
  if found then return ticket.whereto || jsonb_build_object('status', 'accepted', 'checked_in_at', checked); end if;
  select checked_in_at into checked from public.ticket_check_ins where ticket_id = ticket.id;
  return ticket.whereto || jsonb_build_object('status', 'already_checked_in', 'checked_in_at', checked);
end;
$$;

-- Asked just before a notice is delivered. One that is no longer true is dropped.
create or replace function private.notice_is_current(j private.notification_jobs, p_now timestamptz)
returns boolean language plpgsql stable set search_path = '' as $$
begin
  if j.kind = 'offer' then
    return exists (
      select 1 from private.waitlist_entries w join public.event_sessions s on s.id = w.session_id
      join public.events e on e.id = s.event_id
      where w.id = j.waitlist_id and w.state = 'offered' and w.deadline > p_now
        and j.occurrence = w.booking_id::text and s.canceled_at is null and s.starts_at > p_now and e.status = 'published'
    );
  end if;
  if j.kind = 'reminder' then
    -- A buyer's reminder is about a booking, and a holder's about a session.
    return exists (
      select 1 from public.tickets t join public.booking_items i on i.id = t.item_id
      join public.bookings b on b.id = i.booking_id join public.event_sessions s on s.id = b.session_id
      where b.session_id = j.session_id and b.state = 'confirmed'
        and case when j.booking_id is null then t.holder_id = j.recipient
          else b.id = j.booking_id and t.holder_id is null end
        and s.operational_revision = j.revision and s.starts_at > p_now and private.ticket_usable(b, s, t)
        and not exists (select 1 from public.ticket_check_ins ci where ci.ticket_id = t.id)
    );
  end if;
  -- These three say "it is yours", so they need it to be true.
  if j.kind = 'transfer' and j.ticket_id is not null and not exists (
    select 1 from public.tickets t join public.booking_items i on i.id = t.item_id
    join public.bookings b on b.id = i.booking_id
    where t.id = j.ticket_id and coalesce(t.holder_id, b.customer_id) = j.recipient
  ) then return false; end if;
  if j.kind = 'transfer' and j.occurrence = j.transfer_id || ':offered' then
    return exists (select 1 from private.ticket_transfers x
      where x.id = j.transfer_id and x.state = 'pending' and x.expires_at > p_now);
  end if;
  if j.kind = 'transfer' and j.occurrence = j.transfer_id || ':expired' then
    return exists (select 1 from private.ticket_transfers x
      where x.id = j.transfer_id and x.state in ('pending', 'expired') and x.expires_at <= p_now);
  end if;
  return true;
end;
$$;

-- Only now, when nothing above uses the old version any more. PostgreSQL would
-- not have stopped this line earlier: SQL functions fail later, when called.
drop function private.ticket_usable(public.bookings, public.event_sessions, text);

-- As before, with the event's name and what the notice points at. The name is the
-- one the ticket was sold under: the event's own may be a change nobody approved yet.
create or replace function private.notification_inbox(p_page integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to read your inbox.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(recent) order by recent.delivered_at desc, recent.id)
    from (select j.id, j.kind, j.title, j.message, j.booking_id, j.waitlist_id, j.ticket_id, j.transfer_id,
        coalesce((select b.confirmed_event_title from public.bookings b where b.id = coalesce(j.booking_id, (
          select it.booking_id from public.tickets t join public.booking_items it on it.id = t.item_id
          where t.id = coalesce(j.ticket_id,
            (select x.ticket_id from private.ticket_transfers x where x.id = j.transfer_id))
        ))), e.title) as event_title, i.delivered_at, i.read_at
      from private.notification_inbox i join private.notification_jobs j on j.id = i.job_id
      join public.events e on e.id = j.event_id
      where i.recipient = auth.uid() order by i.delivered_at desc, j.id
      limit 26 offset (greatest(1, least(p_page, 1000)) - 1) * 25) recent
  ), '[]'::jsonb);
end;
$$;

-- ---- Offers ----

-- No price, no booking and no code. ticket_id is only for the person who has the ticket.
create function private.transfer_document(x private.ticket_transfers) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id, 'role', case when x.from_id = auth.uid() then 'sender' else 'recipient' end,
    -- It ran out at its deadline, also when nobody has written that down yet.
    'state', case when late.is_late then 'expired' else x.state end,
    'created_at', x.created_at, 'expires_at', x.expires_at,
    'decided_at', case when late.is_late then x.expires_at else x.decided_at end,
    'to_email', x.to_email, 'from_name', nullif(p.display_name, ''),
    'ticket_id', case when auth.uid() = coalesce(t.holder_id, b.customer_id) then t.id end,
    'event_id', b.event_id, 'event_title', b.confirmed_event_title, 'venue_name', b.confirmed_venue,
    'starts_at', coalesce(s.starts_at, b.confirmed_starts_at), 'label', i.label, 'category_name', i.category_name,
    'is_numbered', i.seat_id is not null, 'admission_number', t.admission_number
  )
  from public.tickets t join public.booking_items i on i.id = t.item_id
  join public.bookings b on b.id = i.booking_id join public.event_sessions s on s.id = b.session_id
  left join public.profiles p on p.id = x.from_id
  cross join lateral (select x.state = 'pending' and x.expires_at <= clock_timestamp() as is_late) late
  where t.id = x.ticket_id
$$;

-- An unanswered offer is for whoever has the confirmed address. Once answered, it is
-- for the person who answered. Nobody else learns anything, not even that it exists.
create function private.my_transfer(p_id uuid) returns private.ticket_transfers
language plpgsql stable set search_path = '' as $$
declare
  x private.ticket_transfers;
begin
  perform private.require_customer();
  select * into x from private.ticket_transfers o where o.id = p_id and (
    o.from_id = auth.uid() or o.to_id = auth.uid() or (o.to_id is null and o.to_email = private.confirmed_email())
  );
  if not found then raise exception 'Offer unavailable.' using errcode = 'P0002'; end if;
  return x;
end;
$$;

create function private.ticket_transfer(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.transfer_document(private.my_transfer(p_id));
end;
$$;

-- Asking twice for the same address answers with the same offer. Nothing here tells
-- the sender whether the address has an account.
create function private.offer_ticket(p_ticket uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(coalesce(p_email, '')));
  t public.tickets;
  b public.bookings;
  s public.event_sessions;
  x private.ticket_transfers;
  stamp timestamptz;
  refusal text;
begin
  perform private.require_customer();
  if length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a whole email address.' using errcode = '22023';
  end if;
  select tk.* into t from public.tickets tk where tk.id = p_ticket;
  select bk.* into b from public.bookings bk join public.booking_items i on i.booking_id = bk.id where i.id = t.item_id;
  if b.id is null or b.state <> 'confirmed' or coalesce(t.holder_id, b.customer_id) <> auth.uid() then
    raise exception 'Ticket unavailable.' using errcode = 'P0002';
  end if;
  -- The event's row comes first, as everywhere else. Then read the ticket again.
  s := private.lock_session(b.session_id);
  select tk.* into t from public.tickets tk where tk.id = p_ticket;
  if coalesce(t.holder_id, b.customer_id) <> auth.uid() then
    raise exception 'Ticket unavailable.' using errcode = 'P0002';
  end if;
  stamp := clock_timestamp();
  update private.ticket_transfers set state = 'expired', decided_at = expires_at
  where ticket_id = t.id and state = 'pending' and expires_at <= stamp;
  select * into x from private.ticket_transfers where ticket_id = t.id and state = 'pending';
  if found then
    if x.to_email <> address then
      raise exception 'This ticket is already waiting for an answer. Take that offer back first.' using errcode = 'PT409';
    end if;
    return private.transfer_document(x);
  end if;
  if exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = address) then
    raise exception 'This is your own address, and you already have this ticket.' using errcode = 'PT409';
  end if;
  refusal := private.transfer_refusal(t, b, s, stamp);
  if refusal is not null then raise exception '%', refusal using errcode = 'PT409'; end if;
  if (select count(*) from private.ticket_transfers o
      where o.ticket_id = t.id and o.from_id = auth.uid() and o.created_at > stamp - interval '24 hours') >= 5 then
    raise exception 'You have offered this ticket five times in a day. Try again tomorrow.' using errcode = 'PT409';
  end if;
  insert into private.ticket_transfers(ticket_id, from_id, to_email, created_at, expires_at)
  select t.id, auth.uid(), address, stamp, least(s.starts_at, stamp + make_interval(hours => settings.transfer_hours))
  from private.post_purchase_settings settings returning * into x;
  perform private.enqueue_ticket_notice(u.id, b, x.id || ':offered', 'transfer', null, x.id, null,
    'Someone wants to give you a ticket', 'Open the offer to see who it is from and when it runs out.', stamp)
  from auth.users u where lower(u.email) = address and u.email_confirmed_at is not null;
  -- Waits for the deadline, and is dropped if somebody answers before it.
  perform private.enqueue_ticket_notice(auth.uid(), b, x.id || ':expired', 'transfer', t.id, x.id, null,
    'Your offer ran out', 'Nobody accepted it in time. The ticket is still yours.', x.expires_at);
  return private.transfer_document(x);
end;
$$;

-- Answers with the offer as it is now, so that a second or late answer is not an error.
create function private.respond_to_transfer(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  x private.ticket_transfers := private.my_transfer(p_id);
  t public.tickets;
  b public.bookings;
  s public.event_sessions;
  stamp timestamptz;
begin
  if p_action is null or p_action not in ('accept', 'decline', 'cancel') then
    raise exception 'Invalid answer.' using errcode = '22023';
  end if;
  if (p_action = 'cancel') <> (x.from_id = auth.uid()) then
    raise exception 'This answer is not yours to give.' using errcode = '42501';
  end if;
  select bk.* into b from public.bookings bk join public.booking_items i on i.booking_id = bk.id
    join public.tickets tk on tk.item_id = i.id where tk.id = x.ticket_id;
  s := private.lock_session(b.session_id);
  x := private.my_transfer(p_id);
  stamp := clock_timestamp();
  if x.state <> 'pending' or x.expires_at <= stamp then return private.transfer_document(x); end if;

  if p_action = 'cancel' then
    update private.ticket_transfers set state = 'canceled', decided_at = stamp where id = x.id returning * into x;
    return private.transfer_document(x);
  end if;
  if p_action = 'decline' then
    update private.ticket_transfers set state = 'declined', to_id = auth.uid(), decided_at = stamp
    where id = x.id returning * into x;
    perform private.enqueue_ticket_notice(x.from_id, b, x.id || ':declined', 'transfer', x.ticket_id, x.id, null,
      'Your offer was declined', 'The ticket is still yours, and its code still works.', stamp);
    return private.transfer_document(x);
  end if;

  select tk.* into t from public.tickets tk where tk.id = x.ticket_id;
  if private.transfer_refusal(t, b, s, stamp) is not null then
    update private.ticket_transfers set state = 'closed', decided_at = stamp where id = x.id returning * into x;
    return private.transfer_document(x);
  end if;
  update private.ticket_transfers set state = 'accepted', to_id = auth.uid(), decided_at = stamp, retired_code = t.code
  where id = x.id returning * into x;
  update public.tickets set holder_id = nullif(auth.uid(), b.customer_id),
    code = upper(replace(gen_random_uuid()::text, '-', '')) where id = t.id returning * into t;
  perform private.enqueue_ticket_notice(x.from_id, b, x.id || ':accepted', 'transfer', null, x.id, null,
    'Your ticket was accepted', 'The person you sent it to has taken it. Your old code no longer works.', stamp);
  perform private.enqueue_ticket_notice(auth.uid(), b, x.id || ':received', 'transfer', t.id, x.id, null,
    'The ticket is yours', 'Its code is new. Open it to show it at the door.', stamp);
  perform private.remind_ticket_holder(t, b, s);
  return private.transfer_document(x);
end;
$$;

-- What other people offer to this person now, and what they gave them. One ticket more
-- than a page of 25 shows that there is a next page.
create function private.received_tickets(p_page integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_customer();
  return jsonb_build_object(
    'offers', coalesce((select jsonb_agg(private.transfer_document(o) order by o.expires_at, o.id)
      from (select x.id from private.ticket_transfers x where x.to_email = private.confirmed_email()
        and x.state = 'pending' and x.expires_at > clock_timestamp()
        -- Somebody may have moved to the address that they sent a ticket to.
        and x.from_id <> auth.uid()
        order by x.expires_at, x.id limit 100) waiting
      join private.ticket_transfers o on o.id = waiting.id), '[]'::jsonb),
    'tickets', coalesce((select jsonb_agg(private.ticket_document(t) order by recent.starts_at desc, recent.id)
      from (select tk.id, s.starts_at from public.tickets tk join public.booking_items i on i.id = tk.item_id
        join public.bookings b on b.id = i.booking_id join public.event_sessions s on s.id = b.session_id
        where tk.holder_id = auth.uid() order by s.starts_at desc, tk.id
        limit 26 offset (greatest(1, least(p_page, 1000)) - 1) * 25) recent
      join public.tickets t on t.id = recent.id), '[]'::jsonb)
  );
end;
$$;

-- ---- What ends an offer ----

-- A ticket that was used or is being paid back cannot change hands, whoever caused it.
create function private.close_transfer() returns trigger
language plpgsql set search_path = '' as $$
declare
  ticket uuid;
begin
  if tg_table_name = 'tickets' then ticket := new.id; else ticket := new.ticket_id; end if;
  update private.ticket_transfers set state = 'closed', decided_at = clock_timestamp()
  where ticket_id = ticket and state = 'pending' and expires_at > clock_timestamp();
  return null;
end;
$$;
create trigger close_transfer after update of status on public.tickets
for each row when (old.status is distinct from new.status and new.status <> 'valid') execute function private.close_transfer();
create trigger close_transfer after insert on public.ticket_check_ins
for each row execute function private.close_transfer();

-- ---- Money: only the buyer is paid back ----

alter function private.refund_options(public.bookings, timestamptz) rename to refund_options_baseline;
-- A ticket that somebody else holds can be paid back only when the organizer cancels.
create function private.refund_options(b public.bookings, p_now timestamptz) returns jsonb
language sql set search_path = '' as $$
  select r.document || jsonb_build_object('options', (
    select coalesce(jsonb_agg(case
      when t.holder_id is not null and r.document->>'mode' <> 'organizer_cancel'
      then o.option || jsonb_build_object('eligible', false, 'refund_minor', 0, 'reason', 'You passed this ticket on.')
      else o.option end order by o.place), '[]'::jsonb)
    from jsonb_array_elements(r.document->'options') with ordinality o(option, place)
    join public.tickets t on t.id = (o.option->>'id')::uuid))
  from (select private.refund_options_baseline(b, p_now) as document) r
$$;

-- ---- A moved or canceled session ----

-- As before, and passed_on: how many of the unused tickets somebody other than the buyer holds.
create or replace function private.event_operations(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.events := private.owned_operational_event(p_event);
begin
  return jsonb_build_object(
    'title', e.title, 'policy', private.current_refund_policy(e.id), 'server_now', clock_timestamp(),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
      'revision', s.operational_revision, 'canceled_at', s.canceled_at,
      'unused', tickets.unused, 'passed_on', tickets.passed_on
    ) order by s.starts_at, s.id) from public.event_sessions s
      cross join lateral (select count(*) as unused, count(t.holder_id) as passed_on
        from public.tickets t join public.booking_items i on i.id = t.item_id
        join public.bookings b on b.id = i.booking_id where b.session_id = s.id and t.status <> 'canceled'
        and not exists (select 1 from public.ticket_check_ins ci where ci.ticket_id = t.id)) tickets
      where s.event_id = e.id and s.starts_at is not null), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc, h.id) from (
      select c.id, c.session_id, c.revision, c.old_start, c.old_end, c.new_start, c.new_end,
        op.action, op.reason, op.actor_id, op.created_at
      from private.session_changes c join private.session_operations op on op.id = c.operation_id
      where op.event_id = e.id order by op.created_at desc, c.id limit 100
    ) h), '[]'::jsonb)
  );
end;
$$;

alter function private.change_schedule(uuid, uuid, uuid, text, text, timestamptz, jsonb) rename to change_schedule_baseline;
-- The same as before, and then what it means for tickets that somebody else holds. The
-- new reminders come last: the older function drops every queued reminder of the session.
create function private.change_schedule(
  p_event uuid, p_key uuid, p_session uuid, p_action text, p_reason text, p_new_start timestamptz, p_expected jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  repeated boolean;
  result jsonb;
begin
  perform private.owned_operational_event(p_event);
  perform 1 from public.events where id = p_event for update;
  repeated := exists (select 1 from private.session_operations where id = p_key);
  result := private.change_schedule_baseline(p_event, p_key, p_session, p_action, p_reason, p_new_start, p_expected);
  if repeated then return result; end if;

  update private.ticket_transfers x set state = 'closed', decided_at = clock_timestamp()
  from private.session_changes c join public.bookings b on b.session_id = c.session_id
  join public.booking_items i on i.booking_id = b.id join public.tickets t on t.item_id = i.id
  where c.operation_id = p_key and x.ticket_id = t.id and x.state = 'pending' and x.expires_at > clock_timestamp();

  -- A buyer who has none of the tickets left has nothing to decide.
  delete from private.schedule_decisions d using private.session_changes c
  where c.operation_id = p_key and d.change_id = c.id and d.state = 'pending' and not exists (
    select 1 from public.tickets t join public.booking_items i on i.id = t.item_id
    where i.booking_id = d.booking_id and t.status <> 'canceled' and t.holder_id is null
      and not exists (select 1 from public.ticket_check_ins ci where ci.ticket_id = t.id));

  perform private.enqueue_ticket_notice(t.holder_id, b, 'held:' || c.id,
      case when p_action = 'cancel' then 'cancellation' else 'reschedule' end, t.id, null, c.revision,
      case when p_action = 'cancel' then 'Session canceled' else 'Session rescheduled' end, btrim(p_reason), clock_timestamp()),
    private.remind_ticket_holder(t, b, s)
  from private.session_changes c join public.event_sessions s on s.id = c.session_id
  join public.bookings b on b.session_id = s.id and b.state = 'confirmed'
  join public.booking_items i on i.booking_id = b.id join public.tickets t on t.item_id = i.id
  where c.operation_id = p_key and t.holder_id is not null and t.status <> 'canceled'
    and not exists (select 1 from public.ticket_check_ins ci where ci.ticket_id = t.id);
  return result;
end;
$$;

-- ---- Public functions and grants ----

create function public.offer_ticket(p_ticket uuid, p_email text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.offer_ticket(p_ticket, p_email) $$;
create function public.ticket_transfer(p_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select private.ticket_transfer(p_id) $$;
create function public.respond_to_transfer(p_id uuid, p_action text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.respond_to_transfer(p_id, p_action) $$;
create function public.received_tickets(p_page integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.received_tickets(p_page) $$;

-- Replaced functions keep their grants, and so do renamed ones. New ones start with none.
revoke all on function
  private.enqueue_ticket_notice(uuid, public.bookings, text, text, uuid, uuid, integer, text, text, timestamptz),
  private.ticket_usable(public.bookings, public.event_sessions, public.tickets),
  private.remind_ticket_holder(public.tickets, public.bookings, public.event_sessions),
  private.confirmed_email(),
  private.transfer_refusal(public.tickets, public.bookings, public.event_sessions, timestamptz),
  private.ticket_document(public.tickets),
  private.transfer_document(private.ticket_transfers),
  private.my_transfer(uuid),
  private.close_transfer(),
  private.refund_options(public.bookings, timestamptz),
  private.refund_options_baseline(public.bookings, timestamptz),
  private.change_schedule(uuid, uuid, uuid, text, text, timestamptz, jsonb),
  private.change_schedule_baseline(uuid, uuid, uuid, text, text, timestamptz, jsonb),
  private.offer_ticket(uuid, text), public.offer_ticket(uuid, text),
  private.ticket_transfer(uuid), public.ticket_transfer(uuid),
  private.respond_to_transfer(uuid, text), public.respond_to_transfer(uuid, text),
  private.received_tickets(integer), public.received_tickets(integer)
from public, anon, authenticated, service_role;
grant execute on function
  private.change_schedule(uuid, uuid, uuid, text, text, timestamptz, jsonb),
  private.offer_ticket(uuid, text), public.offer_ticket(uuid, text),
  private.ticket_transfer(uuid), public.ticket_transfer(uuid),
  private.respond_to_transfer(uuid, text), public.respond_to_transfer(uuid, text),
  private.received_tickets(integer), public.received_tickets(integer)
to authenticated;

commit;
