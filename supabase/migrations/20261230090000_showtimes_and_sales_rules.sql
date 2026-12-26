-- F3 (several showtimes and hall conflicts) and F4 (ticket sales rules). The note
-- for the owner is docs/showtimes-and-sales-rules.md. Events that exist already
-- stay as they are: the main hall, no sale dates and no limit.
begin;

-- Empty means the main hall.
alter table public.event_venues add column hall text not null default '' check (length(hall) <= 100);
-- The most tickets that one customer can have for the event. Empty means no limit.
alter table public.events add column customer_limit integer check (customer_limit between 1 and 20);
-- When a ticket type is sold. Empty means no limit on that side.
alter table public.event_ticket_categories
  add column sale_starts_at timestamptz,
  add column sale_ends_at timestamptz,
  add constraint sale_ends_after_start check (sale_ends_at > sale_starts_at);

-- ---- F3: one hall, one showtime at a time ----

create function private.dhaka_words(p_time timestamptz) returns text
language sql stable set search_path = '' as $$
  select to_char(p_time at time zone 'Asia/Dhaka', 'FMDD Mon YYYY, HH24:MI')
$$;

-- Two events are in the same hall when these are equal. "Main hall" is the same
-- as nothing.
create function private.hall_key(v public.event_venues) returns text
language sql immutable set search_path = '' as $$
  select jsonb_agg(case when place = 3 and part = 'main hall' then '' else part end order by place)::text
  from (
    select lower(btrim(regexp_replace(raw, '[[:space:]]+', ' ', 'g'))) as part, place
    from unnest(array[v.name, v.city, v.hall]) with ordinality x(raw, place)
  ) parts
$$;

-- Refuses showtimes that overlap another one in the same hall: all of an event,
-- or only the given ones. Callers hold the event's row. The hall's lock comes
-- after it, and every query below sees what was committed while waiting for it.
-- Times that are over on both sides are history and block nothing.
create function private.require_free_hall(p_event uuid, p_sessions uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  place text;
  own_times text;
  taken_times text;
begin
  select private.hall_key(v) into place from public.event_venues v where v.event_id = p_event;
  if place is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('hall:' || place, 0));
  with clash as (
    select s.id, s.starts_at, o.event_id = p_event as own
    from public.event_sessions s join public.event_sessions o
      on o.id <> s.id and o.starts_at < s.ends_at and s.starts_at < o.ends_at
      and greatest(s.ends_at, o.ends_at) > clock_timestamp()
    where s.event_id = p_event and s.canceled_at is null and o.canceled_at is null
      and (p_sessions is null or s.id = any(p_sessions))
      and (o.event_id = p_event or exists (
        select 1 from public.events e join public.event_venues v on v.event_id = e.id
        where e.id = o.event_id and private.hall_key(v) = place and (e.status = 'published' or exists (
          select 1 from public.bookings b where b.event_id = e.id and b.state = 'confirmed'))
      ))
  ), named as (
    select distinct id, starts_at, own from clash
  )
  select string_agg(private.dhaka_words(starts_at), '; ' order by starts_at) filter (where named.own),
    string_agg(private.dhaka_words(starts_at), '; ' order by starts_at) filter (where not named.own)
  into own_times, taken_times from named;
  -- The other event can be private, so nothing about it is said.
  if own_times is not null or taken_times is not null then
    raise exception 'Hall conflict (Dhaka time).%', coalesce(' Overlapping another showtime of this event: ' || own_times || '.', '')
      || coalesce(' Overlapping another event in the same hall: ' || taken_times || '.', '') using errcode = 'PT409';
  end if;
end;
$$;

-- The venue cannot change once somebody has paid, and the hall belongs to it.
create or replace function private.guard_paid_venue()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.name, new.address, new.city, new.hall, new.event_id) is distinct from
     (old.name, old.address, old.city, old.hall, old.event_id) then
    perform 1 from public.events where id = old.event_id for update;
    if exists (select 1 from public.bookings where event_id = old.event_id and state = 'confirmed') then
      raise exception 'The venue has confirmed bookings.' using errcode = 'PT409';
    end if;
  end if;
  return new;
end;
$$;

-- The newest one, and the hall has to be free when a host submits and when an
-- administrator approves.
create or replace function private.transition_event(p_id uuid,p_version integer,p_action text,p_feedback text) returns public.events
language plpgsql security definer set search_path='' as $$
declare e public.events; previous text; target text;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into e from public.events where id=p_id for update;
 if not found then raise exception 'Event unavailable' using errcode='P0002'; end if;
 if p_action='submit' then
  if not private.approved_host() or e.host_id<>auth.uid() then raise exception 'Owner required' using errcode='42501'; end if;
  target:='pending_review';
 elsif p_action in ('publish','request_changes') then
  if not public.has_role('admin') then raise exception 'Administrator required' using errcode='42501'; end if;
  target:=case when p_action='publish' then 'published' else 'changes_requested' end;
 else raise exception 'Invalid action' using errcode='22023'; end if;
 if e.version is distinct from p_version then raise exception 'Stale decision; refresh' using errcode='PT409'; end if;
 if (p_action='submit' and e.status not in ('draft','changes_requested')) or (p_action<>'submit' and e.status<>'pending_review') then raise exception 'Invalid transition' using errcode='PT409'; end if;
 if p_action='submit' and (e.title !~ '[^[:space:]]' or e.description !~ '[^[:space:]]' or e.category='' or
  not exists(select 1 from public.event_venues where event_id=e.id and name ~ '[^[:space:]]' and address ~ '[^[:space:]]' and city ~ '[^[:space:]]') or
  not exists(select 1 from public.event_sessions where event_id=e.id) or exists(select 1 from public.event_sessions where event_id=e.id and (starts_at is null or ends_at is null or ends_at<=starts_at)) or
  not exists(select 1 from public.event_ticket_categories where event_id=e.id) or exists(select 1 from public.event_ticket_categories where event_id=e.id and (name !~ '[^[:space:]]' or price_minor is null or capacity is null))) then
  raise exception 'Complete event, venue, schedule and tickets before submission' using errcode='22023';
 end if;
 p_feedback:=nullif(regexp_replace(p_feedback,'^[[:space:]]+|[[:space:]]+$','','g'),'');
 if (p_action='request_changes' and p_feedback is null) or length(p_feedback)>2000 then raise exception 'Feedback required (maximum 2000)' using errcode='22023'; end if;
 if p_action in ('submit','publish') then perform private.require_free_hall(e.id,null); end if;
 previous:=e.status;
 update public.events set status=target,version=version+1,updated_at=now() where id=e.id returning * into e;
 insert into public.event_reviews(event_id,actor_id,previous_status,new_status,feedback) values(e.id,auth.uid(),previous,target,p_feedback);
 return e;
end; $$;

-- As before. A new time has to be free in the hall.
create or replace function private.change_schedule(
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
  if p_action = 'reschedule' then
    -- It raises when a new time is taken, and then nothing above has happened.
    perform private.require_free_hall(p_event, array(select session_id from private.session_changes where operation_id = p_key));
  end if;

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

-- ---- F4: when a ticket type is sold, and to whom ----

create function private.sale_state(c public.event_ticket_categories, p_now timestamptz) returns text
language sql immutable set search_path = '' as $$
  select case when c.sale_starts_at > p_now then 'soon' when c.sale_ends_at <= p_now then 'ended' else 'open' end
$$;
-- Left out when they say nothing.
create function private.sale_times(c public.event_ticket_categories) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('sale_starts_at', c.sale_starts_at, 'sale_ends_at', c.sale_ends_at))
$$;

-- Whether the caller can take so many more tickets of these types now. Callers
-- hold the event's row, so two requests of one customer cannot both pass.
create function private.require_sale(e public.events, p_categories uuid[], p_quantity integer, p_now timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  c public.event_ticket_categories;
  mine integer;
begin
  select t.* into c from public.event_ticket_categories t
  where t.event_id = e.id and t.id = any(p_categories) and private.sale_state(t, p_now) <> 'open'
  order by t.position, t.id limit 1;
  if found and private.sale_state(c, p_now) = 'soon' then
    raise exception 'Not on sale yet: %. Sales start on % (Dhaka time).', c.name, private.dhaka_words(c.sale_starts_at)
      using errcode = 'PT409';
  elsif found then
    raise exception 'The sale has ended: %. Choose another ticket type.', c.name using errcode = 'PT409';
  end if;
  if e.customer_limit is null then return; end if;
  mine := private.guest_tickets(e.id, auth.uid(), p_now);
  if mine + p_quantity > e.customer_limit then
    raise exception 'This is over the limit. One customer can have up to % for this event, and you have % already.',
      case e.customer_limit when 1 then '1 ticket' else e.customer_limit || ' tickets' end, mine using errcode = 'PT409';
  end if;
end;
$$;

-- The newest one, with the sale and the limit checked under the event's lock.
create or replace function private.create_reservation(p_session uuid,p_key uuid,p_seats uuid[],p_ga jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; s public.event_sessions; b public.bookings; canonical jsonb; ids uuid[]; item record; requested integer; used bigint; booking uuid; stamp timestamptz;
 guest private.event_invitations; mine integer; wanted integer;
begin
 if auth.uid() is null or not public.has_role('customer') then raise exception 'Customer required' using errcode='42501'; end if;
 if p_session is null or p_key is null or p_seats is null or p_ga is null or jsonb_typeof(p_ga)<>'array' then raise exception 'Invalid request' using errcode='22023'; end if;
 if cardinality(p_seats)>20 or jsonb_array_length(p_ga)>20 then raise exception 'Maximum 20 items' using errcode='22023'; end if;
 select coalesce(array_agg(x order by x),'{}'::uuid[]) into ids from unnest(p_seats) x;
 if cardinality(ids)<>(select count(distinct x) from unnest(ids) x) or array_position(ids,null) is not null then raise exception 'Duplicate or invalid seat' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_ga) x where jsonb_typeof(x)<>'object' or (x->>'quantity') is null or (x->>'quantity') !~ '^[0-9]+$' or (x->>'quantity')::numeric not between 1 and 20 or (x->>'category_id') is null) then raise exception 'Invalid quantities' using errcode='22023'; end if;
 if (select count(distinct (x->>'category_id')::uuid) from jsonb_array_elements(p_ga) x)<>jsonb_array_length(p_ga) then raise exception 'Duplicate category' using errcode='22023'; end if;
 if cardinality(ids)+coalesce((select sum((x->>'quantity')::integer) from jsonb_array_elements(p_ga) x),0) not between 1 and 20 then raise exception 'Choose 1 to 20 tickets' using errcode='22023'; end if;
 select jsonb_build_object('session_id',p_session,'seats',to_jsonb(ids),'ga',coalesce((select jsonb_agg(jsonb_build_object('category_id',(x->>'category_id')::uuid,'quantity',(x->>'quantity')::integer) order by (x->>'category_id')::uuid) from jsonb_array_elements(p_ga) x),'[]'::jsonb)) into canonical;
 -- Per-customer retry lock precedes the event lock, including cross-session retries.
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_key::text,0));
 select * into b from public.bookings where customer_id=auth.uid() and idempotency_key=p_key;
 if found then
  if b.request<>canonical then raise exception 'Retry key reused with different selection' using errcode='PT409'; end if;
  perform 1 from public.events where id=b.event_id for update;
  perform private.expire_session(b.session_id);
  return private.booking_json(b.id);
 end if;
 select * into s from public.event_sessions where id=p_session;
 if not found then raise exception 'Session unavailable' using errcode='P0002'; end if;
 select * into e from public.events where id=s.event_id for update;
 -- Re-read after taking the lock: a host may have edited the schedule while waiting.
 select * into s from public.event_sessions where id=p_session;
 stamp:=clock_timestamp();
 if e.status<>'published' or s.canceled_at is not null or s.starts_at is null or s.starts_at<=stamp then raise exception 'Session is not accepting reservations' using errcode='PT409'; end if;
 perform private.expire_session_at(s.id,stamp);
 wanted:=cardinality(ids)+coalesce((select sum((x->>'quantity')::integer) from jsonb_array_elements(p_ga) x),0);
 if e.visibility='private' then
  guest:=private.own_invitation(e.id);
  if guest.state is distinct from 'accepted' then raise exception 'This event is private. Only guests who accepted an invitation can buy tickets.' using errcode='PT409'; end if;
  mine:=private.guest_tickets(e.id,auth.uid(),stamp);
  if mine+wanted>guest.ticket_limit then
   raise exception 'This is over your limit. Your invitation is for % and you have % already.',case guest.ticket_limit when 1 then '1 ticket' else guest.ticket_limit||' tickets' end,mine using errcode='PT409';
  end if;
 end if;
 if (select count(*) from public.event_seats st join public.event_ticket_categories t on t.id=st.category_id where st.id=any(ids) and st.event_id=e.id and not st.blocked and t.inventory_kind='numbered' and t.price_minor is not null)<>cardinality(ids) then raise exception 'Invalid seat selection' using errcode='22023'; end if;
 perform private.require_sale(e,array(select category_id from public.event_seats where id=any(ids)) || array(select (x->>'category_id')::uuid from jsonb_array_elements(p_ga) x),wanted,stamp);
 if exists(select 1 from public.booking_items i join public.bookings booked on booked.id=i.booking_id where i.seat_id=any(ids) and booked.session_id=s.id and private.item_allocation(i,booked,stamp)>0) then raise exception 'A selected seat is unavailable' using errcode='PT409'; end if;
 for item in select * from jsonb_array_elements(p_ga) loop
  requested:=(item.value->>'quantity')::integer;
  if not exists(select 1 from public.event_ticket_categories t where t.id=(item.value->>'category_id')::uuid and t.event_id=e.id and t.inventory_kind='general_admission' and t.capacity is not null and t.price_minor is not null) then raise exception 'Invalid admission category' using errcode='22023'; end if;
  used:=private.ga_remaining(s.id,(item.value->>'category_id')::uuid,stamp);
  if used<requested then raise exception 'Not enough tickets remain' using errcode='PT409'; end if;
 end loop;
 booking:=private.insert_hold(auth.uid(),e.id,s.id,p_key,canonical,ids,p_ga,stamp+private.hold_duration());
 return private.booking_json(booking);
end; $$;

create or replace function private.join_waitlist(p_session uuid, p_category uuid, p_quantity integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.event_sessions;
  c public.event_ticket_categories;
  w private.waitlist_entries;
  stamp timestamptz;
  available integer;
begin
  perform private.require_customer();
  if p_quantity is null or p_quantity not between 1 and 20 then
    raise exception 'Choose 1 to 20 admissions.' using errcode = '22023';
  end if;
  s := private.lock_session(p_session);
  stamp := clock_timestamp();
  if s.canceled_at is not null or s.starts_at is null or s.starts_at <= stamp
    or not exists (select 1 from public.events where id = s.event_id and status = 'published') then
    raise exception 'This session is unavailable.' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.events where id = s.event_id and visibility = 'private') then
    raise exception 'This event is private, so it has no waitlist.' using errcode = 'PT409';
  end if;
  select * into c from public.event_ticket_categories where id = p_category and event_id = s.event_id and price_minor is not null;
  if not found then raise exception 'Category unavailable.' using errcode = 'P0002'; end if;
  perform private.expire_session_at(s.id, stamp);
  select * into w from private.waitlist_entries
  where customer_id = auth.uid() and session_id = s.id and category_id = c.id and state in ('queued', 'offered');
  if found then
    if w.quantity <> p_quantity then raise exception 'Leave your active entry before changing quantity.' using errcode = 'PT409'; end if;
    return private.waitlist_document(w);
  end if;
  perform private.require_sale(e, array[c.id], p_quantity, stamp) from public.events e where e.id = s.event_id;
  if c.inventory_kind = 'numbered' then
    available := cardinality(private.free_seats(s.id, c.id, stamp, p_quantity));
  else
    available := private.ga_remaining(s.id, c.id, stamp);
  end if;
  if available >= p_quantity then raise exception 'These tickets are available now. Book them from the event page.' using errcode = 'PT409'; end if;
  if p_quantity > coalesce(c.capacity, 0) or (c.inventory_kind = 'numbered'
    and p_quantity > (
      -- An offer never splits people over two sections, so the largest one counts.
      select coalesce(max(n), 0) from (
        select count(*) as n from public.event_seats where category_id = c.id and not blocked group by section_index
      ) section
    )) then
    raise exception 'This quantity exceeds the category capacity.' using errcode = 'PT409';
  end if;
  insert into private.waitlist_entries(customer_id, event_id, session_id, category_id, quantity)
  values (auth.uid(), s.event_id, s.id, c.id, p_quantity) returning * into w;
  return private.waitlist_document(w);
end;
$$;

-- Offers go around create_reservation. Somebody who would be over the limit, or
-- whose ticket type is not on sale, keeps the place in the queue.
create or replace function private.allocate_waitlist(p_session uuid, p_stamp timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  s public.event_sessions;
  most integer;
  entry record;
  offer_deadline timestamptz;
  offer_duration interval;
  free jsonb := '{}'::jsonb;
  seats uuid[];
  ga jsonb;
  booking uuid;
begin
  select * into s from public.event_sessions where id = p_session;
  if s.canceled_at is not null or s.starts_at is null or s.starts_at <= p_stamp
    or not exists (select 1 from public.events where id = s.event_id and status = 'published') then
    return;
  end if;
  select customer_limit into most from public.events where id = s.event_id;
  select make_interval(mins => offer_minutes) into offer_duration from private.post_purchase_settings;
  for entry in
    select w.*, c.inventory_kind from private.waitlist_entries w
    join public.event_ticket_categories c on c.id = w.category_id
    where w.session_id = p_session and w.state = 'queued' and c.price_minor is not null
      and private.sale_state(c, p_stamp) = 'open'
    order by w.created_at, w.id
  loop
    if not free ? entry.category_id::text then
      free := free || jsonb_build_object(entry.category_id, case when entry.inventory_kind = 'numbered'
        then private.most_free_seats(s.id, entry.category_id, p_stamp)
        else private.ga_remaining(s.id, entry.category_id, p_stamp) end);
    end if;
    if (free->>entry.category_id::text)::integer < entry.quantity then continue; end if;
    -- Asked for each one: an offer a moment ago counts as well.
    if most is not null and private.guest_tickets(s.event_id, entry.customer_id, p_stamp) + entry.quantity > most then
      continue;
    end if;
    seats := '{}'::uuid[];
    ga := '[]'::jsonb;
    if entry.inventory_kind = 'numbered' then
      seats := private.free_seats(s.id, entry.category_id, p_stamp, entry.quantity);
    else
      ga := jsonb_build_array(jsonb_build_object('category_id', entry.category_id, 'quantity', entry.quantity));
    end if;
    offer_deadline := least(s.starts_at, p_stamp + offer_duration);
    booking := private.insert_hold(entry.customer_id, s.event_id, s.id, gen_random_uuid(),
      jsonb_build_object('waitlist_id', entry.id), seats, ga, offer_deadline);
    free := free - entry.category_id::text;
    update private.waitlist_entries set state = 'offered', booking_id = booking, deadline = offer_deadline
    where id = entry.id;
    perform private.enqueue_notice(entry.customer_id, s.event_id, s.id, booking::text, 'offer',
      null, entry.id, s.operational_revision, 'Waitlist offer available',
      'Your requested tickets are held. Open your waitlist to see the deadline and respond.');
  end loop;
end;
$$;

-- What is not on sale cannot be chosen. The times say why.
create or replace function private.session_availability(p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events;
  s public.event_sessions;
  stamp timestamptz;
begin
  select * into s from public.event_sessions where id = p_session;
  if not found then raise exception 'Session unavailable' using errcode = 'P0002'; end if;
  select * into e from public.events where id = s.event_id for update;
  if e.status <> 'published' or not private.may_see_event(e) then raise exception 'Event unavailable' using errcode = 'P0002'; end if;
  select * into s from public.event_sessions where id = p_session;
  stamp := clock_timestamp();
  perform private.expire_session_at(s.id, stamp);
  return jsonb_build_object(
    'session_id', s.id, 'server_now', stamp,
    'eligible', coalesce(s.canceled_at is null and s.starts_at > stamp, false),
    'canceled', s.canceled_at is not null,
    'preview', private.room_of(e),
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object('name', st.section, 'level', st.level, 'beside', st.beside,
        'aisles', to_jsonb(st.aisles)) order by st.section_index)
      from public.event_seats st where st.event_id = e.id and st.row_index = 0 and st.seat_number = 1
    ), '[]'::jsonb),
    'seats', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', st.id, 'category_id', st.category_id, 'section', st.section,
          'row_label', st.row_label, 'row_index', st.row_index, 'seat_number', st.seat_number,
          'columns', st.columns, 'label', st.label,
          'available', s.canceled_at is null and not st.blocked and taken.id is null
            and private.sale_state(c, stamp) = 'open')
        -- Left out when they say nothing, because every visitor asks for this often.
        || case when st.level = 'balcony' then '{"level":"balcony"}'::jsonb else '{}'::jsonb end
        || case when st.accessible then '{"accessible":true}'::jsonb else '{}'::jsonb end
        || case when st.blocked then '{"blocked":true}'::jsonb else '{}'::jsonb end
        order by st.section_index, st.row_index, st.seat_number)
      from public.event_seats st join public.event_ticket_categories c on c.id = st.category_id
        left join private.taken_seats(s.id, stamp) taken(id) on taken.id = st.id
      where st.event_id = e.id
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'price_minor', t.price_minor,
        'kind', t.inventory_kind, 'remaining', case when t.inventory_kind = 'general_admission' then
          case when s.canceled_at is null and private.sale_state(t, stamp) = 'open'
            then private.ga_remaining(s.id, t.id, stamp) else 0 end else null end)
        || private.sale_times(t)
        order by t.position, t.id)
      from public.event_ticket_categories t where t.event_id = e.id
    ), '[]'::jsonb)
  );
end;
$$;

-- ---- What visitors see ----

create or replace function private.event_booking(p_event uuid) returns text
language sql stable security definer set search_path = '' as $$
  with open_sessions as (
    select s.id, s.event_id from public.event_sessions s
    where s.event_id = p_event and s.canceled_at is null and s.starts_at > now()
  ), on_sale as (
    select t.* from public.event_ticket_categories t
    where t.event_id = p_event and private.sale_state(t, now()) <> 'ended'
  )
  select case
    when not exists (select 1 from open_sessions) or not exists (select 1 from on_sale) then 'closed'
    when exists (
      select 1 from open_sessions s join public.event_seats seat on seat.event_id = s.event_id
      where not seat.blocked and seat.category_id in (select id from on_sale) and not exists (
        select 1 from public.booking_items i join public.bookings b on b.id = i.booking_id
        where i.seat_id = seat.id and b.session_id = s.id and private.item_allocation(i, b, now()) > 0
      )
    ) or exists (
      select 1 from open_sessions s join on_sale t on t.event_id = s.event_id
      where t.inventory_kind = 'general_admission' and private.ga_remaining(s.id, t.id, now()) > 0
    ) then 'open'
    else 'sold_out'
  end
  from public.events e where e.id = p_event and e.status = 'published' and private.may_see_event(e)
$$;

create or replace view public.event_details with (security_invoker = true) as
select e.id, e.host_id, e.slug, e.title, e.description, e.category, e.organizer_name, e.status, e.version,
  e.created_at, e.updated_at,
  (select jsonb_build_object('name', v.name, 'address', v.address, 'city', v.city, 'hall', v.hall)
    from public.event_venues v where v.event_id = e.id) as venue,
  coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
      'canceled_at', s.canceled_at) order by s.id)
    from public.event_sessions s where s.event_id = e.id), '[]'::jsonb) as sessions,
  coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'price_minor', t.price_minor,
      'capacity', t.capacity, 'kind', t.inventory_kind)
      || private.sale_times(t) order by t.position, t.id)
    from public.event_ticket_categories t where t.event_id = e.id), '[]'::jsonb) as tickets,
  (select path from public.event_posters p where p.event_id = e.id) as poster,
  (select min(starts_at) from public.event_sessions s
    where s.event_id = e.id and s.canceled_at is null and s.ends_at > now()) as next_session,
  (select min(price_minor) from public.event_ticket_categories t
    where t.event_id = e.id and private.sale_state(t, now()) <> 'ended') as starting_price,
  e.visibility, e.customer_limit
from public.events e;

-- As before, without the prices of ticket types whose sale has ended.
create or replace function public.browse_events(
  p_query text default '', p_category text default '', p_location text default '',
  p_from date default null, p_to date default null,
  p_min bigint default null, p_max bigint default null,
  p_available boolean default false, p_sort text default 'soonest', p_page integer default 1
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with matches as (
    select d.* from public.event_details d
    where d.status = 'published' and d.next_session is not null
      and (p_query = '' or strpos(lower(d.title), lower(p_query)) > 0)
      and (p_category = '' or d.category = p_category)
      and (p_location = '' or strpos(lower(d.venue->>'city'), lower(p_location)) > 0)
      and ((p_from is null and p_to is null) or exists (
        select 1 from public.event_sessions s
        where s.event_id = d.id and s.canceled_at is null and s.ends_at > now()
          and (p_from is null or s.starts_at >= p_from::timestamp at time zone 'Asia/Dhaka')
          and (p_to is null or s.starts_at < (p_to + 1)::timestamp at time zone 'Asia/Dhaka')
      ))
      and ((p_min is null and p_max is null) or exists (
        select 1 from public.event_ticket_categories t
        where t.event_id = d.id and private.sale_state(t, now()) <> 'ended' and (p_min is null or t.price_minor >= p_min)
          and (p_max is null or t.price_minor <= p_max)
      ))
      and (not coalesce(p_available, false) or private.event_booking(d.id) = 'open')
  ), ranked as (
    select m.*, row_number() over (order by
      case when p_sort = 'price' then m.starting_price end,
      case when p_sort = 'newest' then private.event_first_published(m.id) end desc nulls last,
      m.next_session, m.id) as place
    from matches m
  ), page as (
    select * from ranked order by place
    limit 12 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 12
  )
  select jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(to_jsonb(page) - 'place'
        || jsonb_build_object('booking', private.event_booking(page.id)) order by place)
      from page
    ), '[]'::jsonb),
    'total', (select count(*) from matches),
    'page', greatest(1, least(coalesce(p_page, 1), 1000)),
    'pageSize', 12
  )
$$;

-- ---- Saving ----

-- Both lists are the whole of what the event has: a row without an id is new, and
-- one that is left out goes. save_event has checked who is asking.
create function private.save_showtimes(p_event uuid, p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  item record;
  old public.event_sessions;
  s timestamptz;
  en timestamptz;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows)
    > greatest(20, (select count(*) from public.event_sessions where event_id = p_event)) then
    raise exception 'An event has 1 to 20 showtimes.' using errcode = '22023';
  end if;
  if (select count(x->>'id') <> count(distinct x->>'id') from jsonb_array_elements(p_rows) x) then
    raise exception 'A showtime is listed twice.' using errcode = '22023';
  end if;
  for old in select * from public.event_sessions x where x.event_id = p_event
    and not exists (select 1 from jsonb_array_elements(p_rows) r where r->>'id' = x.id::text) order by x.starts_at, x.id
  loop
    -- One that was moved or canceled has a history that has to stay.
    if exists (select 1 from public.bookings where session_id = old.id)
      or exists (select 1 from private.waitlist_entries where session_id = old.id)
      or exists (select 1 from private.session_changes where session_id = old.id)
      or exists (select 1 from private.session_operations where session_id = old.id) then
      raise exception 'The showtime on % has been held, booked, waited for or rescheduled, so it cannot be removed.',
        private.dhaka_words(old.starts_at) using errcode = 'PT409';
    end if;
    delete from public.event_sessions where id = old.id;
  end loop;
  for item in select value from jsonb_array_elements(p_rows) with ordinality order by ordinality loop
    s := nullif(item.value->>'starts_at', '')::timestamptz;
    en := nullif(item.value->>'ends_at', '')::timestamptz;
    if nullif(item.value->>'id', '') is null then
      insert into public.event_sessions(event_id, starts_at, ends_at) values (p_event, s, en);
      continue;
    end if;
    select * into old from public.event_sessions where id = (item.value->>'id')::uuid and event_id = p_event;
    if not found then raise exception 'Choose showtimes of this event.' using errcode = '22023'; end if;
    -- The editor knows minutes only.
    if (date_trunc('minute', old.starts_at), date_trunc('minute', old.ends_at)) is not distinct from (s, en) then continue; end if;
    if old.canceled_at is not null or exists (
      select 1 from public.bookings b where b.session_id = old.id and private.allocated(b.state, b.expires_at, clock_timestamp())
    ) or exists (
      select 1 from private.waitlist_entries where session_id = old.id and state in ('queued', 'offered')
    ) then
      raise exception 'The showtime on % is canceled, booked or waited for. Move or cancel it under "Schedule and refund policy".',
        private.dhaka_words(old.starts_at) using errcode = 'PT409';
    end if;
    update public.event_sessions set starts_at = s, ends_at = en where id = old.id;
  end loop;
end;
$$;

create function private.save_ticket_types(p_event uuid, p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  item record;
  old public.event_ticket_categories;
  category uuid;
  price numeric;
  cap numeric;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows)
    > greatest(8, (select count(*) from public.event_ticket_categories where event_id = p_event)) then
    raise exception 'An event has 1 to 8 ticket types.' using errcode = '22023';
  end if;
  if (select count(x->>'id') <> count(distinct x->>'id') from jsonb_array_elements(p_rows) x) then
    raise exception 'A ticket type is listed twice.' using errcode = '22023';
  end if;
  for old in select * from public.event_ticket_categories x where x.event_id = p_event
    and not exists (select 1 from jsonb_array_elements(p_rows) r where r->>'id' = x.id::text) order by x.position, x.id
  loop
    if old.inventory_kind = 'numbered' then
      raise exception 'Numbered seats are removed in the seating editor.' using errcode = 'PT409';
    end if;
    if exists (select 1 from public.booking_items where category_id = old.id)
      or exists (select 1 from private.waitlist_entries where category_id = old.id) then
      raise exception 'Somebody has held, booked or waited for the ticket type %, so it cannot be removed.', old.name using errcode = 'PT409';
    end if;
    delete from public.event_ticket_categories where id = old.id;
  end loop;
  for item in select value, ordinality::integer - 1 as place from jsonb_array_elements(p_rows) with ordinality order by ordinality loop
    price := nullif(item.value->>'price_minor', '')::numeric;
    cap := nullif(item.value->>'capacity', '')::numeric;
    if price <> trunc(price) or cap <> trunc(cap) then
      raise exception 'A price and a quota are whole numbers.' using errcode = '22023';
    end if;
    category := nullif(item.value->>'id', '')::uuid;
    if category is null then
      insert into public.event_ticket_categories(event_id) values (p_event) returning id into category;
    elsif not exists (select 1 from public.event_ticket_categories where id = category and event_id = p_event) then
      raise exception 'Choose ticket types of this event.' using errcode = '22023';
    end if;
    update public.event_ticket_categories set name = coalesce(btrim(item.value->>'name'), ''), price_minor = price,
      -- A hall decides how many seats there are.
      capacity = coalesce(private.layout_capacity(id), cap), position = item.place,
      sale_starts_at = nullif(item.value->>'sale_starts_at', '')::timestamptz,
      sale_ends_at = nullif(item.value->>'sale_ends_at', '')::timestamptz
    where id = category;
  end loop;
end;
$$;

-- The editor may send the hall, the limit and the two lists. Without them,
-- nothing about them changes.
create or replace function private.save_event(p_id uuid,p_version integer,p_data jsonb) returns public.events
language plpgsql security definer set search_path='' as $$
declare e public.events; old_status text; poster text; s timestamptz; en timestamptz; price numeric; cap numeric;
begin
 if not private.approved_host() then raise exception 'Approved host required' using errcode='42501'; end if;
 if p_id is null then
  insert into public.events(host_id,organizer_name) select auth.uid(),organizer_name from public.host_profiles where user_id=auth.uid() returning * into e;
 else
  select * into e from public.events where id=p_id for update;
  if not found then raise exception 'Event unavailable' using errcode='P0002'; end if;
  if e.host_id<>auth.uid() then raise exception 'Not owner' using errcode='42501'; end if;
  if e.version is distinct from p_version or e.status='pending_review' then raise exception 'Stale or locked event' using errcode='PT409'; end if;
 end if;
 old_status:=e.status;
 s:=nullif(p_data->>'starts_at','')::timestamptz; en:=nullif(p_data->>'ends_at','')::timestamptz;
 price:=nullif(p_data->>'price_minor','')::numeric; cap:=nullif(p_data->>'capacity','')::numeric;
 if price<>trunc(price) or cap<>trunc(cap) then raise exception 'Integer price and capacity required' using errcode='22023'; end if;
 poster:=nullif(p_data->>'poster','');
 if poster is not null and (split_part(poster,'/',1)<>auth.uid()::text or split_part(poster,'/',2)<>e.id::text or not exists(select 1 from storage.objects where bucket_id='event-posters' and name=poster)) then
  raise exception 'Invalid owned poster' using errcode='42501';
 end if;
 if p_data?'visibility' and p_data->>'visibility' is distinct from e.visibility and exists(select 1 from public.bookings where event_id=e.id) then
  raise exception 'Somebody has already held or booked tickets, so the event cannot change between public and private.' using errcode='PT409';
 end if;
 update public.events set visibility=coalesce(p_data->>'visibility',visibility),customer_limit=case when p_data?'customer_limit' then nullif(p_data->>'customer_limit','')::integer else customer_limit end,title=coalesce(btrim(p_data->>'title'),''),description=coalesce(btrim(p_data->>'description'),''),category=coalesce(p_data->>'category',''),
 status=case when old_status='published' then 'draft' else old_status end,version=case when p_id is null then 1 else version+1 end,updated_at=now() where id=e.id returning * into e;
 insert into public.event_venues as v(event_id,name,address,city,hall) values(e.id,coalesce(btrim(p_data->>'venue_name'),''),coalesce(btrim(p_data->>'address'),''),coalesce(btrim(p_data->>'city'),''),coalesce(btrim(p_data->>'hall'),''))
 on conflict(event_id) do update set name=excluded.name,address=excluded.address,city=excluded.city,hall=case when p_data?'hall' then excluded.hall else v.hall end;
 -- Without the lists, the first session and category change, as before.
 if p_data?'sessions' then perform private.save_showtimes(e.id,p_data->'sessions');
 elsif exists(select 1 from public.event_sessions where event_id=e.id) then
  update public.event_sessions set starts_at=s,ends_at=en where id=(select id from public.event_sessions where event_id=e.id order by id limit 1);
 else insert into public.event_sessions(event_id,starts_at,ends_at) values(e.id,s,en); end if;
 if p_data?'tickets' then perform private.save_ticket_types(e.id,p_data->'tickets');
 elsif exists(select 1 from public.event_ticket_categories where event_id=e.id) then
  update public.event_ticket_categories set name=coalesce(btrim(p_data->>'ticket_name'),''),price_minor=price,capacity=coalesce(private.layout_capacity(id),cap) where id=(select id from public.event_ticket_categories where event_id=e.id order by position,id limit 1);
 else insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values(e.id,coalesce(btrim(p_data->>'ticket_name'),''),price,cap); end if;
 if poster is null then delete from public.event_posters where event_id=e.id;
 else insert into public.event_posters(event_id,path) values(e.id,poster) on conflict(event_id) do update set path=excluded.path; end if;
 if p_id is null or old_status<>e.status then
  insert into public.event_reviews(event_id,actor_id,previous_status,new_status) values(e.id,auth.uid(),case when p_id is null then null else old_status end,e.status);
 end if;
 return e;
end; $$;

-- It changes ticket types by id, so their sale dates stay. A new price in the
-- hall counts towards the 8 ticket types of an event.
alter function private.save_seating(uuid, integer, jsonb) rename to save_seating_baseline;
create function private.save_seating(p_event uuid, p_version integer, p_layout jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  before bigint := (select count(*) from public.event_ticket_categories where event_id = p_event);
  result jsonb := private.save_seating_baseline(p_event, p_version, p_layout);
begin
  if (select count(*) from public.event_ticket_categories where event_id = p_event) > greatest(8, before) then
    raise exception 'An event has 1 to 8 ticket types, with the prices in the hall.' using errcode = '22023';
  end if;
  return result;
end;
$$;

-- A new function can be called by everybody until this. Replaced ones keep their grants.
revoke all on function
  private.dhaka_words(timestamptz), private.hall_key(public.event_venues), private.require_free_hall(uuid, uuid[]),
  private.sale_state(public.event_ticket_categories, timestamptz), private.sale_times(public.event_ticket_categories),
  private.require_sale(public.events, uuid[], integer, timestamptz),
  private.save_showtimes(uuid, jsonb), private.save_ticket_types(uuid, jsonb),
  private.save_seating_baseline(uuid, integer, jsonb), private.save_seating(uuid, integer, jsonb)
from public, anon, authenticated, service_role;
grant execute on function private.save_seating(uuid, integer, jsonb) to authenticated;
-- The view and browse_events ask as the visitor. They only compare times of a row
-- that the visitor already reads.
grant execute on function
  private.sale_state(public.event_ticket_categories, timestamptz), private.sale_times(public.event_ticket_categories)
to anon, authenticated, service_role;

commit;
