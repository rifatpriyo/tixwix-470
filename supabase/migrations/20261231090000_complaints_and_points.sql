-- F19: complaints about a booking. F23: loyalty points. The note for the owner
-- is docs/complaints-and-points.md. It adds, and replaces five functions.
begin;

-- ---- F19: complaints ----

create table private.complaints (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique generated always as identity (start with 1001),
  booking_id uuid not null references public.bookings(id),
  topic text not null check (topic in ('tickets', 'event', 'refund', 'other')),
  -- open       the host has to answer
  -- answered   the buyer has to say whether that solves it
  -- passed_on  an administrator has to decide
  -- solved and closed are the end
  state text not null default 'open' check (state in ('open', 'answered', 'passed_on', 'solved', 'closed')),
  opened_at timestamptz not null default clock_timestamp(),
  -- Since when the host owes an answer.
  waiting_since timestamptz not null default clock_timestamp(),
  passed_on_at timestamptz,
  ended_at timestamptz,
  outcome text check (outcome in ('accepted', 'rejected')),
  note text check (length(note) between 1 and 1000),
  decided_by uuid references auth.users(id),
  check ((state in ('solved', 'closed')) = (ended_at is not null)),
  check ((state = 'closed') = (outcome is not null) and (state = 'closed') = (note is not null)
    and (state = 'closed') = (decided_by is not null)),
  check (state not in ('passed_on', 'closed') or passed_on_at is not null)
);
create unique index complaints_one_open on private.complaints(booking_id) where state not in ('solved', 'closed');
create index complaints_booking on private.complaints(booking_id, opened_at desc);
create index complaints_passed_on on private.complaints(state, passed_on_at) where passed_on_at is not null;

create table private.complaint_messages (
  id bigint primary key generated always as identity,
  complaint_id uuid not null references private.complaints(id),
  author text not null check (author in ('buyer', 'host')),
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index complaint_messages_complaint on private.complaint_messages(complaint_id, id);
revoke all on private.complaints, private.complaint_messages from public, anon, authenticated, service_role;

create function private.keep_ended_complaint() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'complaints' then
    if old.state in ('solved', 'closed') then
      raise exception 'A closed case never changes.' using errcode = 'PT409';
    end if;
  elsif tg_op <> 'INSERT' or exists (
    select 1 from private.complaints where id = new.complaint_id and state in ('passed_on', 'solved', 'closed')) then
    raise exception 'The messages of a case never change.' using errcode = 'PT409';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger keep_ended_complaint before update or delete on private.complaints
  for each row execute function private.keep_ended_complaint();
create trigger keep_ended_complaint before insert or update or delete on private.complaint_messages
  for each row execute function private.keep_ended_complaint();

alter table private.notification_jobs drop constraint notification_jobs_kind_check;
alter table private.notification_jobs add constraint notification_jobs_kind_check check (kind in
  ('purchase', 'reminder', 'cancellation', 'reschedule', 'refund', 'offer', 'offer_closed', 'transfer', 'complaint'));

-- When the host has not answered for this long, the buyer may pass a case on.
create function private.answer_time() returns interval
language sql immutable set search_path = '' as $$ select interval '3 days' $$;

create function private.may_pass_on(c private.complaints) returns boolean
language sql stable set search_path = '' as $$
  select c.state = 'answered' or (c.state = 'open' and c.waiting_since + private.answer_time() <= clock_timestamp())
$$;

-- p_for is 'buyer', 'host' or 'admin'. The buyer's address is in none of them,
-- and only the buyer gets the booking's id.
create function private.complaint_document(c private.complaints, p_for text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'number', c.number, 'topic', c.topic, 'state', c.state, 'opened_at', c.opened_at,
    'passed_on_at', c.passed_on_at, 'ended_at', c.ended_at, 'outcome', c.outcome, 'note', c.note,
    'event_title', b.confirmed_event_title, 'starts_at', coalesce(s.starts_at, b.confirmed_starts_at),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'author', m.author, 'body', m.body, 'created_at', m.created_at) order by m.id), '[]'::jsonb)
      from private.complaint_messages m where m.complaint_id = c.id)
  ) || case p_for
    when 'buyer' then jsonb_build_object('booking_id', c.booking_id, 'may_pass_on', private.may_pass_on(c),
      'pass_on_from', case when c.state = 'open' then c.waiting_since + private.answer_time() end)
    else jsonb_build_object('buyer_name', nullif(p.display_name, '')) || case p_for
      when 'admin' then jsonb_build_object('organizer_name', e.organizer_name,
        'own', auth.uid() in (e.host_id, b.customer_id))
      else '{}'::jsonb end
  end
  from public.bookings b join public.events e on e.id = b.event_id
  join public.event_sessions s on s.id = b.session_id
  left join public.profiles p on p.id = b.customer_id
  where b.id = c.booking_id
$$;

create function private.complaint_words(p_words text, p_most integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  words text := btrim(coalesce(p_words, ''), E' \t\r\n');
begin
  if length(words) not between 1 and p_most then
    raise exception 'Write a text that is not empty and not too long.' using errcode = '22023';
  end if;
  return words;
end;
$$;

create function private.booking_complaints(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  perform private.require_customer();
  select * into b from public.bookings where id = p_booking and customer_id = auth.uid();
  if not found then raise exception 'Booking unavailable.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(private.complaint_document(c, 'buyer') order by c.opened_at desc, c.id)
    from private.complaints c where c.booking_id = b.id), '[]'::jsonb);
end;
$$;

create function private.open_complaint(p_booking uuid, p_topic text, p_words text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.owns_checkout(p_booking);
  words text := private.complaint_words(p_words, 2000);
  c private.complaints;
begin
  if p_topic is null or p_topic not in ('tickets', 'event', 'refund', 'other') then
    raise exception 'Choose what it is about.' using errcode = '22023';
  end if;
  if b.state <> 'confirmed' then
    raise exception 'Only a paid booking can have a complaint.' using errcode = 'PT409';
  end if;
  insert into private.complaints(booking_id, topic) values (b.id, p_topic)
  on conflict (booking_id) where state not in ('solved', 'closed') do nothing returning * into c;
  if c.id is null then
    raise exception 'This booking already has an open complaint.' using errcode = 'PT409';
  end if;
  insert into private.complaint_messages(complaint_id, author, body) values (c.id, 'buyer', words);
  return private.complaint_document(c, 'buyer');
end;
$$;

-- What the buyer does with a complaint: 'reply' with words, 'solve' or 'pass_on'.
create function private.continue_complaint(p_id uuid, p_action text, p_words text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c private.complaints;
begin
  perform private.require_customer();
  if p_action is null or p_action not in ('reply', 'solve', 'pass_on') then
    raise exception 'Choose what to do with the complaint.' using errcode = '22023';
  end if;
  select found_one.* into c from private.complaints found_one join public.bookings b on b.id = found_one.booking_id
  where found_one.id = p_id and b.customer_id = auth.uid() for update of found_one;
  if not found then raise exception 'Complaint unavailable.' using errcode = 'P0002'; end if;
  if p_action = 'pass_on' and not private.may_pass_on(c) then
    raise exception '%', case when c.state = 'open'
      then 'You can pass this on when the organizer has not answered for 3 days.'
      else 'This case can no longer be passed on.' end using errcode = 'PT409';
  end if;
  if p_action <> 'pass_on' and c.state <> 'answered' then
    raise exception 'There is no answer from the organizer to respond to.' using errcode = 'PT409';
  end if;
  if p_action = 'reply' then
    insert into private.complaint_messages(complaint_id, author, body)
    values (c.id, 'buyer', private.complaint_words(p_words, 2000));
    update private.complaints set state = 'open', waiting_since = clock_timestamp() where id = c.id returning * into c;
  elsif p_action = 'solve' then
    update private.complaints set state = 'solved', ended_at = clock_timestamp() where id = c.id returning * into c;
  else
    update private.complaints set state = 'passed_on', passed_on_at = clock_timestamp() where id = c.id returning * into c;
  end if;
  return private.complaint_document(c, 'buyer');
end;
$$;

create function private.require_host() returns void
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
end;
$$;

-- What waits for an answer comes first, the longest wait at the top.
create function private.host_complaints(p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_host();
  return coalesce((select jsonb_agg(private.complaint_document(page.c, 'host') order by page.place) from (
    select c, row_number() over (order by (c.state = 'open') desc,
      case when c.state = 'open' then c.waiting_since end, c.opened_at desc, c.id) as place
    from private.complaints c join public.bookings b on b.id = c.booking_id
    join public.events e on e.id = b.event_id where e.host_id = auth.uid()
    order by place limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
  ) page), '[]'::jsonb);
end;
$$;

create function private.tell_buyer(c private.complaints, p_occurrence text, p_title text, p_message text) returns void
language sql set search_path = '' as $$
  select private.enqueue_notice(b.customer_id, b.event_id, b.session_id, c.id || ':' || p_occurrence, 'complaint',
    b.id, null, null, p_title, p_message)
  from public.bookings b where b.id = c.booking_id
$$;

create function private.answer_complaint(p_id uuid, p_words text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c private.complaints;
  words text;
  message bigint;
begin
  perform private.require_host();
  words := private.complaint_words(p_words, 2000);
  select found_one.* into c from private.complaints found_one join public.bookings b on b.id = found_one.booking_id
  join public.events e on e.id = b.event_id
  where found_one.id = p_id and e.host_id = auth.uid() for update of found_one;
  if not found then raise exception 'Complaint unavailable.' using errcode = 'P0002'; end if;
  if c.state <> 'open' then
    raise exception 'This complaint is not waiting for your answer.' using errcode = 'PT409';
  end if;
  insert into private.complaint_messages(complaint_id, author, body) values (c.id, 'host', words) returning id into message;
  update private.complaints set state = 'answered' where id = c.id returning * into c;
  perform private.tell_buyer(c, message::text, 'Your complaint has an answer',
    'The organizer answered case ' || c.number || '. Say whether it is solved.');
  return private.complaint_document(c, 'host');
end;
$$;

-- 'waiting': the longest wait first. 'closed': the latest decision first.
create function private.complaint_queue(p_list text, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(private.complaint_document(page.c, 'admin') order by page.place) from (
    select c, row_number() over (order by c.ended_at desc nulls last, c.passed_on_at, c.id) as place
    from private.complaints c where c.state = case when p_list = 'closed' then 'closed' else 'passed_on' end
    order by place limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
  ) page), '[]'::jsonb);
end;
$$;

-- The outcome moves no money. Refunds have their own functions.
create function private.decide_complaint(p_id uuid, p_outcome text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c private.complaints;
  words text;
begin
  perform private.require_admin();
  words := private.complaint_words(p_note, 1000);
  if p_outcome is null or p_outcome not in ('accepted', 'rejected') then
    raise exception 'Accept or reject the complaint.' using errcode = '22023';
  end if;
  select * into c from private.complaints where id = p_id and passed_on_at is not null for update;
  if not found then raise exception 'Complaint unavailable.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.bookings b join public.events e on e.id = b.event_id
    where b.id = c.booking_id and auth.uid() in (e.host_id, b.customer_id)) then
    raise exception 'Another administrator has to decide on this case.' using errcode = 'PT409';
  end if;
  if c.state <> 'passed_on' then
    raise exception 'This case is already closed.' using errcode = 'PT409';
  end if;
  update private.complaints set state = 'closed', outcome = p_outcome, note = words, decided_by = auth.uid(),
    ended_at = clock_timestamp() where id = c.id returning * into c;
  perform private.tell_buyer(c, 'outcome', 'Your case is closed',
    'TixWix ' || p_outcome || ' the complaint in case ' || c.number || '. Read the note on the booking''s page.');
  return private.complaint_document(c, 'admin');
end;
$$;

-- ---- F23: points ----

create table private.point_rules (
  only_row boolean primary key default true check (only_row),
  -- One point for every full amount of this size that was paid.
  earn_minor bigint not null check (earn_minor > 0),
  -- What one point pays for.
  value_minor bigint not null check (value_minor > 0),
  -- The part of a booking that points can pay for.
  most_percent integer not null check (most_percent between 1 and 100),
  expire_months integer not null check (expire_months > 0)
);
insert into private.point_rules(earn_minor, value_minor, most_percent, expire_months) values (10000, 100, 50, 12);

create table private.point_entries (
  id bigint primary key generated always as identity,
  customer_id uuid not null references auth.users(id),
  booking_id uuid references public.bookings(id),
  refund_id uuid references private.refunds(id),
  kind text not null check (kind in ('earned', 'used', 'returned', 'taken_back', 'expired')),
  points integer not null,
  created_at timestamptz not null default clock_timestamp(),
  check (case when kind in ('earned', 'returned') then points > 0 else points < 0 end),
  check ((kind = 'expired') = (booking_id is null) and (kind in ('returned', 'taken_back')) = (refund_id is not null))
);
create unique index point_entries_booking on private.point_entries(booking_id, kind) where kind in ('earned', 'used');
create unique index point_entries_refund on private.point_entries(refund_id, kind) where refund_id is not null;
create index point_entries_customer on private.point_entries(customer_id, id desc);
create index point_entries_reversals on private.point_entries(booking_id);
revoke all on private.point_rules, private.point_entries from public, anon, authenticated, service_role;

create function private.keep_points() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The history of points never changes.' using errcode = 'PT409';
end;
$$;
create trigger keep_points before update or delete on private.point_entries
  for each row execute function private.keep_points();

-- Points are kept in discount_minor, as a promo code is. This says how many.
alter table public.bookings
  add column points_used integer not null default 0 check (points_used >= 0),
  add constraint points_or_promo check (points_used = 0 or applied_promo_code is null);
alter table public.payment_attempts
  add column points_used integer not null default 0 check (points_used >= 0),
  add constraint points_or_promo check (points_used = 0 or promo_code is null);
create index payment_attempts_points on public.payment_attempts(booking_id) where state = 'pending' and points_used > 0;

-- After the event's row, never before it. Two checkouts of one customer, for two
-- events, meet here.
create function private.lock_points(p_customer uuid) returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('points:' || p_customer::text, 0))
$$;

-- What is free, whether it has expired or not, and when it does. One statement:
-- a payment that ends right now is either still pending or in the ledger.
create function private.points_now(p_customer uuid, out free integer, out expires_at timestamptz)
language sql stable set search_path = '' as $$
  select (coalesce((select sum(p.points) from private.point_entries p where p.customer_id = p_customer), 0)
    - coalesce((select sum(a.points_used) from public.payment_attempts a join public.bookings b on b.id = a.booking_id
      where b.customer_id = p_customer and b.state = 'pending' and a.state = 'pending' and a.points_used > 0
        and a.expires_at > clock_timestamp()), 0))::integer,
    (select max(p.created_at) from private.point_entries p
      where p.customer_id = p_customer and p.kind in ('earned', 'used')) + make_interval(months => rules.expire_months)
  from private.point_rules rules
$$;

create function private.points_balance(p_customer uuid) returns integer
language sql stable set search_path = '' as $$
  select case when n.free > 0 and n.expires_at <= clock_timestamp() then 0 else n.free end
  from private.points_now(p_customer) n
$$;

create function private.write_expired_points(p_customer uuid) returns void
language sql set search_path = '' as $$
  insert into private.point_entries(customer_id, kind, points)
  select p_customer, 'expired', -n.free from private.points_now(p_customer) n where n.free > 0
$$;

create function private.most_points(b public.bookings) returns integer
language sql stable set search_path = '' as $$
  select least(greatest(private.points_balance(b.customer_id), 0),
    b.total_minor * rules.most_percent / 100 / rules.value_minor)::integer
  from private.point_rules rules
$$;

create function private.booking_points(b public.bookings) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('used', b.points_used, 'value_minor', rules.value_minor,
    'most', case when b.state = 'pending' then private.most_points(b) else 0 end,
    'earns', case b.state
      when 'confirmed' then coalesce((select p.points from private.point_entries p where p.booking_id = b.id and p.kind = 'earned'), 0)
      else (b.total_minor - b.discount_minor) / rules.earn_minor end)
  from private.point_rules rules
$$;

create or replace function private.booking_json(p_id uuid) returns jsonb
language sql set search_path = '' as $$
  select private.booking_json_baseline(p_id) || jsonb_build_object(
    'refund_policy', case when b.state = 'confirmed' then b.accepted_refund_policy else coalesce(
      (select a.accepted_refund_policy from public.payment_attempts a where a.booking_id = b.id and a.state = 'pending'),
      private.current_refund_policy(b.event_id)
    ) end,
    'session_canceled', s.canceled_at is not null,
    'points', private.booking_points(b)
  )
  from public.bookings b join public.event_sessions s on s.id = b.session_id where b.id = p_id
$$;

-- As before. A code takes the place of points.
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
    select * into c from public.promo_campaigns where event_id = b.event_id and code = upper(btrim(p_code));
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

-- Points take the place of a code. 0 takes them away again.
create function private.apply_checkout_points(p_id uuid, p_points integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_checkout(p_id);
  most integer;
begin
  if p_points is null or p_points < 0 then
    raise exception 'Enter how many points to use.' using errcode = '22023';
  end if;
  if not private.checkout_open(b, clock_timestamp()) then
    raise exception 'This reservation can no longer be paid.' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.payment_attempts where booking_id = p_id and state = 'pending') then
    raise exception 'Finish the current payment attempt before changing your points.' using errcode = 'PT409';
  end if;
  perform private.lock_points(b.customer_id);
  most := private.most_points(b);
  if p_points > most then
    raise exception 'You can use at most % points for this booking.', most using errcode = 'PT409';
  end if;
  if p_points <> b.points_used then
    update public.bookings set applied_promo_id = null, applied_promo_code = null, applied_promo_version = null,
      points_used = p_points, discount_minor = p_points * (select value_minor from private.point_rules),
      quote_version = quote_version + 1
    where id = p_id;
  end if;
  return private.booking_json(p_id);
end;
$$;

-- As before, and points are counted again: they may have been used elsewhere.
create or replace function private.begin_demo_payment(p_id uuid, p_key uuid, p_quote_version integer, p_policy uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_checkout(p_id);
  a public.payment_attempts;
  c public.promo_campaigns;
  stamp timestamptz := clock_timestamp();
  starts timestamptz;
  policy jsonb;
  most integer;
begin
  if p_key is null or p_quote_version is null then
    raise exception 'Payment retry key and quote version required.' using errcode = '22023';
  end if;
  select * into a from public.payment_attempts where booking_id = p_id and idempotency_key = p_key;
  if found then
    if a.quote_version <> p_quote_version or a.accepted_refund_policy->>'id' is distinct from p_policy::text then
      raise exception 'This retry key belongs to an earlier quote.' using errcode = 'PT409';
    end if;
    return private.attempt_json(a);
  end if;
  policy := private.current_refund_policy(b.event_id);
  if policy->>'id' is distinct from p_policy::text then
    raise exception 'Review and accept the current refund policy before paying.' using errcode = 'PT409';
  end if;
  if not private.checkout_open(b, stamp) then
    raise exception 'This reservation can no longer be paid.' using errcode = 'PT409';
  end if;
  if b.quote_version <> p_quote_version then
    raise exception 'The checkout price changed. Review the current total.' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.payment_attempts where booking_id = p_id and state = 'pending') then
    raise exception 'A payment attempt is already waiting for a result.' using errcode = 'PT409';
  end if;
  if b.applied_promo_id is not null then
    select * into c from public.promo_campaigns where id = b.applied_promo_id;
    if c.version is distinct from b.applied_promo_version then
      raise exception 'The campaign changed. Apply the code again or remove it to continue.' using errcode = 'PT409';
    end if;
    if private.promo_discount(b, c, stamp) <> b.discount_minor then
      raise exception 'Review the promo discount before paying.' using errcode = 'PT409';
    end if;
  end if;
  if b.points_used > 0 then
    perform private.lock_points(b.customer_id);
    most := private.most_points(b);
    if b.points_used > most then
      raise exception 'You can use at most % points for this booking now. Change the number to continue.', most
        using errcode = 'PT409';
    end if;
    if b.discount_minor <> b.points_used * (select value_minor from private.point_rules) then
      raise exception 'What a point is worth has changed. Take your points away and use them again.' using errcode = 'PT409';
    end if;
  end if;
  select starts_at into starts from public.event_sessions where id = b.session_id;
  insert into public.payment_attempts (
    booking_id, idempotency_key, quote_version, currency, subtotal_minor, discount_minor, promo_code, points_used, expires_at, accepted_refund_policy
  ) values (
    p_id, p_key, p_quote_version, b.currency, b.total_minor, b.discount_minor, b.applied_promo_code, b.points_used, least(b.expires_at, starts), policy || jsonb_build_object('accepted_at', stamp)
  ) returning * into a;
  if c.id is not null then
    insert into public.promo_redemptions(attempt_id, campaign_id, customer_id)
    values (a.id, c.id, b.customer_id);
  end if;
  return private.attempt_json(a);
end;
$$;

-- As before, and it writes down the points. The event's row is locked already.
create or replace function private.purchase_completed() returns trigger
language plpgsql set search_path = '' as $$
declare
  s public.event_sessions;
  a public.payment_attempts;
  late boolean;
begin
  select * into a from public.payment_attempts where booking_id = new.id and state = 'succeeded';
  new.accepted_refund_policy := a.accepted_refund_policy;
  new.points_used := coalesce(a.points_used, 0);
  perform private.lock_points(new.customer_id);
  select n.expires_at <= clock_timestamp() into late from private.points_now(new.customer_id) n;
  insert into private.point_entries(customer_id, booking_id, kind, points)
  select new.customer_id, new.id, 'used', -new.points_used where new.points_used > 0
  on conflict (booking_id, kind) where kind in ('earned', 'used') do nothing;
  -- What is left had expired before this purchase, so the new points start alone.
  if late then perform private.write_expired_points(new.customer_id); end if;
  insert into private.point_entries(customer_id, booking_id, kind, points)
  select new.customer_id, new.id, 'earned', a.amount_minor / rules.earn_minor
  from private.point_rules rules where a.amount_minor >= rules.earn_minor
  on conflict (booking_id, kind) where kind in ('earned', 'used') do nothing;
  select * into s from public.event_sessions where id = new.session_id;
  perform private.enqueue_notice(new.customer_id, new.event_id, new.session_id, new.id::text,
    'purchase', new.id, null, s.operational_revision, 'Purchase confirmed',
    'Your tickets for ' || coalesce(new.confirmed_event_title, 'the event') || ' are ready.');
  perform private.enqueue_reminder(new, s);
  return new;
end;
$$;

-- Points follow the money: from all that was paid back so far, less what earlier
-- refunds did. The last taka brings back exactly the rest.
create function private.reverse_points(b public.bookings, r private.refunds) returns void
language plpgsql set search_path = '' as $$
declare
  paid bigint;
  refunded bigint;
  late boolean;
begin
  perform private.lock_points(b.customer_id);
  select amount_minor into paid from public.payment_attempts where id = r.payment_id;
  select least(sum(amount_minor), paid) into refunded from private.refunds where booking_id = b.id and state = 'succeeded';
  if coalesce(paid, 0) = 0 then return; end if;
  select n.expires_at <= clock_timestamp() into late from private.points_now(b.customer_id) n;
  insert into private.point_entries(customer_id, booking_id, refund_id, kind, points)
  select b.customer_id, b.id, r.id, change.kind, change.points from (
    select 'returned' as kind, coalesce(-sum(points) filter (where kind = 'used'), 0) * refunded / paid
      - coalesce(sum(points) filter (where kind = 'returned'), 0) as points
    from private.point_entries where booking_id = b.id
    union all
    select 'taken_back', -(coalesce(sum(points) filter (where kind = 'earned'), 0) * refunded / paid
      + coalesce(sum(points) filter (where kind = 'taken_back'), 0))
    from private.point_entries where booking_id = b.id
  ) change where change.points <> 0;
  if late then perform private.write_expired_points(b.customer_id); end if;
end;
$$;

-- As before, and a refund that succeeded reverses the points.
create or replace function private.record_refund_state(
  r private.refunds, p_state text, p_source text, p_actor uuid, p_reference uuid, p_detail text
) returns private.refunds language plpgsql set search_path = '' as $$
declare
  updated private.refunds;
  b public.bookings;
begin
  update private.refunds set state = p_state, updated_at = clock_timestamp() where id = r.id returning * into updated;
  insert into private.refund_history(refund_id, actor_id, source, state, provider_reference, detail)
  values (r.id, p_actor, p_source, p_state, p_reference, p_detail);
  if p_state in ('succeeded', 'failed') then
    update public.tickets t set status = case when p_state = 'succeeded' then 'canceled' else 'valid' end
    where t.status = 'refund_pending' and exists (
      select 1 from private.refund_items i where i.refund_id = r.id and i.ticket_id = t.id
    );
  end if;
  select * into b from public.bookings where id = r.booking_id;
  if p_state = 'succeeded' then
    perform private.expire_session(b.session_id);
    perform private.reverse_points(b, updated);
  end if;
  perform private.enqueue_notice(b.customer_id, b.event_id, b.session_id, r.id::text || ':' || p_state,
    'refund', b.id, null, null, 'Refund ' || p_state,
    case p_state
      when 'processing' then 'Your selected admissions are held while your cancellation is processed.'
      when 'succeeded' then 'Your selected admissions were canceled. See booking details for the refund amount.'
      when 'uncertain' then 'Your admissions are on hold while the provider result is reviewed.'
      else 'The provider reported a failure. See your booking for the current ticket status.'
    end);
  return updated;
end;
$$;

-- The menu asks this to learn whether the database has this file.
create function private.point_rules() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to continue.' using errcode = '42501'; end if;
  return (select to_jsonb(rules) - 'only_row' from private.point_rules rules);
end;
$$;

create function private.my_points(p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_customer();
  return (select jsonb_build_object('rules', private.point_rules(), 'balance', private.points_balance(auth.uid()),
    -- Only when there is something that can expire, or that just did.
    'expires_at', case when n.free > 0 then n.expires_at end,
    'entries', coalesce((select jsonb_agg(to_jsonb(page) order by page.id desc) from (
      select p.id, p.kind, p.points, p.created_at, p.booking_id, b.confirmed_event_title as event_title
      from private.point_entries p left join public.bookings b on b.id = p.booking_id
      where p.customer_id = auth.uid() order by p.id desc
      limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
    ) page), '[]'::jsonb))
    from private.points_now(auth.uid()) n);
end;
$$;

-- ---- Who may call what ----

create function public.booking_complaints(p_booking uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.booking_complaints(p_booking) $$;
create function public.open_complaint(p_booking uuid, p_topic text, p_words text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.open_complaint(p_booking, p_topic, p_words) $$;
create function public.continue_complaint(p_id uuid, p_action text, p_words text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.continue_complaint(p_id, p_action, p_words) $$;
create function public.host_complaints(p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.host_complaints(p_page) $$;
create function public.answer_complaint(p_id uuid, p_words text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.answer_complaint(p_id, p_words) $$;
create function public.complaint_queue(p_list text, p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.complaint_queue(p_list, p_page) $$;
create function public.decide_complaint(p_id uuid, p_outcome text, p_note text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.decide_complaint(p_id, p_outcome, p_note) $$;
create function public.apply_checkout_points(p_id uuid, p_points integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.apply_checkout_points(p_id, p_points) $$;
create function public.point_rules() returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.point_rules() $$;
create function public.my_points(p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.my_points(p_page) $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.keep_ended_complaint(), private.answer_time(), private.may_pass_on(private.complaints),
  private.complaint_document(private.complaints, text), private.complaint_words(text, integer),
  private.require_host(), private.tell_buyer(private.complaints, text, text, text),
  private.keep_points(), private.lock_points(uuid), private.points_now(uuid), private.points_balance(uuid),
  private.write_expired_points(uuid), private.most_points(public.bookings), private.booking_points(public.bookings),
  private.reverse_points(public.bookings, private.refunds),
  private.booking_complaints(uuid), public.booking_complaints(uuid),
  private.open_complaint(uuid, text, text), public.open_complaint(uuid, text, text),
  private.continue_complaint(uuid, text, text), public.continue_complaint(uuid, text, text),
  private.host_complaints(integer), public.host_complaints(integer),
  private.answer_complaint(uuid, text), public.answer_complaint(uuid, text),
  private.complaint_queue(text, integer), public.complaint_queue(text, integer),
  private.decide_complaint(uuid, text, text), public.decide_complaint(uuid, text, text),
  private.apply_checkout_points(uuid, integer), public.apply_checkout_points(uuid, integer),
  private.point_rules(), public.point_rules(), private.my_points(integer), public.my_points(integer)
from public, anon, authenticated, service_role;
grant execute on function
  private.booking_complaints(uuid), public.booking_complaints(uuid),
  private.open_complaint(uuid, text, text), public.open_complaint(uuid, text, text),
  private.continue_complaint(uuid, text, text), public.continue_complaint(uuid, text, text),
  private.host_complaints(integer), public.host_complaints(integer),
  private.answer_complaint(uuid, text), public.answer_complaint(uuid, text),
  private.complaint_queue(text, integer), public.complaint_queue(text, integer),
  private.decide_complaint(uuid, text, text), public.decide_complaint(uuid, text, text),
  private.apply_checkout_points(uuid, integer), public.apply_checkout_points(uuid, integer),
  private.point_rules(), public.point_rules(), private.my_points(integer), public.my_points(integer)
to authenticated;

commit;
