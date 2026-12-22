-- F2: halls with several sections, each with its own ticket category, on a floor
-- or a balcony, up to 600 seats. Additive: seats that exist already become one
-- floor section and keep their ids, labels and bookings. assign_seating stays as
-- it was.
begin;

-- The room that the 3D hall draws. Empty means: decide from the event category.
alter table public.events add column room text
  check (room in ('concert', 'cinema', 'comedy', 'sports', 'auditorium'));

-- A layout adds categories beside the one that the event editor changes, which
-- has to stay the first. Ids are random, so they cannot tell which it is.
alter table public.event_ticket_categories
  add column position integer not null default 0 check (position >= 0);

alter table public.event_seats
  -- Order of the sections: the floor first, front to back, then the balcony.
  add column section_index integer not null default 0 check (section_index between 0 and 7),
  add column level text not null default 'floor' check (level in ('floor', 'balcony')),
  -- Stands next to the section before it, not behind it.
  add column beside boolean not null default false,
  -- Seat numbers that an aisle follows. Empty for a layout from assign_seating,
  -- where clients put one aisle in the middle of rows of ten or more.
  add column aisles integer[],
  add column accessible boolean not null default false,
  add column blocked boolean not null default false;

-- Wider limits. save_seating below is stricter, and assign_seating keeps its own.
alter table public.event_seats
  drop constraint event_seats_seat_number_check,
  drop constraint event_seats_row_index_check,
  drop constraint event_seats_columns_check,
  drop constraint event_seats_event_id_label_key;
alter table public.event_seats
  add constraint event_seats_seat_number_check check (seat_number between 1 and 40),
  add constraint event_seats_row_index_check check (row_index between 0 and 25),
  add constraint event_seats_columns_check check (columns between 1 and 40),
  -- Each section has its own row A.
  add constraint event_seats_event_section_label_key unique (event_id, section, label);

create function private.room_of(e public.events) returns text
language sql immutable set search_path = '' as $$
  select coalesce(e.room, case e.category
    when 'concert' then 'concert' when 'movie' then 'cinema'
    when 'comedy' then 'comedy' when 'sports' then 'sports' else 'auditorium' end)
$$;

-- ---- Saving and reading a layout ----

-- One whole number from a layout, or a clear refusal.
create function private.layout_number(p_value jsonb, p_low integer, p_high integer, p_name text)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  number numeric;
begin
  if jsonb_typeof(p_value) = 'number' then number := (p_value #>> '{}')::numeric; end if;
  if number is null or number <> trunc(number) or number not between p_low and p_high then
    raise exception '% must be a whole number from % to %.', p_name, p_low, p_high using errcode = '22023';
  end if;
  return number::integer;
end;
$$;

-- Labels like "C4" of seats that a section of this size really has.
create function private.layout_labels(p_value jsonb, p_rows integer, p_columns integer)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
  labels text[];
begin
  if coalesce(jsonb_typeof(p_value), 'null') = 'null' then return '{}'::text[]; end if;
  if jsonb_typeof(p_value) <> 'array' then
    raise exception 'List the marked seats of a section.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct coalesce(x, '')), '{}'::text[]) into labels
  from jsonb_array_elements_text(p_value) x;
  if exists (select 1 from unnest(labels) x where x !~ '^[A-Z][1-9][0-9]?$') or exists (
    select 1 from unnest(labels) x where ascii(x) - 64 > p_rows or substr(x, 2)::integer > p_columns
  ) then
    raise exception 'A marked seat is not in its section.' using errcode = '22023';
  end if;
  return labels;
end;
$$;

-- What a host or an administrator needs to draw, change or review a hall.
create function private.seating_document(p_event uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'event_id', e.id, 'version', e.version,
    -- What the host chose, and what is drawn when nothing was chosen.
    'room', e.room, 'preview', private.room_of(e),
    -- Somebody has held or booked in a numbered category, so the layout stays.
    'locked', exists (
      select 1 from public.booking_items i join public.event_ticket_categories t on t.id = i.category_id
      where t.event_id = e.id and t.inventory_kind = 'numbered'
    ),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'price_minor', t.price_minor,
        'kind', t.inventory_kind, 'capacity', t.capacity) order by t.position, t.id)
      from public.event_ticket_categories t where t.event_id = e.id
    ), '[]'::jsonb),
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', first.section, 'category_id', first.category_id, 'level', first.level,
        'beside', first.beside, 'aisles', to_jsonb(first.aisles), 'columns', first.columns,
        'rows', size.rows, 'accessible', size.accessible, 'blocked', size.blocked
      ) order by first.section_index)
      from public.event_seats first cross join lateral (
        select max(st.row_index) + 1 as rows,
          coalesce(jsonb_agg(st.label order by st.row_index, st.seat_number) filter (where st.accessible), '[]'::jsonb) as accessible,
          coalesce(jsonb_agg(st.label order by st.row_index, st.seat_number) filter (where st.blocked), '[]'::jsonb) as blocked
        from public.event_seats st where st.event_id = e.id and st.section_index = first.section_index
      ) size
      -- Every section has a seat A1, and it knows all that the section shares.
      where first.event_id = e.id and first.row_index = 0 and first.seat_number = 1
    ), '[]'::jsonb)
  )
  from public.events e where e.id = p_event
$$;

create function private.seating_layout(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.managed_event(p_event);
  return private.seating_document(p_event);
end;
$$;

-- Replaces the whole hall of an event. Same rules, lock and order of checks as
-- assign_seating. `p_layout` is
--   {room, categories: [{id, name, price_minor}],
--    sections: [{name, category, level, beside, rows, columns, aisles, accessible, blocked}]}
-- where a category without an id is new, and `category` counts from 0.
create function private.save_seating(p_event uuid, p_version integer, p_layout jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events;
  item record;
  kinds jsonb := p_layout->'categories';
  parts jsonb := p_layout->'sections';
  ids uuid[] := '{}';
  names text[] := '{}';
  prices bigint[] := '{}';
  sizes integer[];
  sections text[] := '{}';
  title text;
  category uuid;
  place integer;
  storey text;
  before text;
  next_to boolean;
  row_count integer;
  column_count integer;
  gaps integer[];
  accessible_seats text[];
  blocked_seats text[];
  across integer := 0;
  band integer := 0;
  deep integer := 0;
  total integer := 0;
begin
  if not private.approved_host() then raise exception 'Approved host required' using errcode = '42501'; end if;
  select * into e from public.events where id = p_event for update;
  if not found or e.host_id <> auth.uid() then raise exception 'Owned event required' using errcode = '42501'; end if;
  if e.version is distinct from p_version or e.status = 'pending_review' then
    raise exception 'Refresh event before editing' using errcode = 'PT409';
  end if;

  if jsonb_typeof(p_layout) is distinct from 'object' or jsonb_typeof(kinds) is distinct from 'array'
    or jsonb_typeof(parts) is distinct from 'array'
    or jsonb_array_length(kinds) not between 1 and 8 or jsonb_array_length(parts) not between 1 and 8 then
    raise exception 'A layout needs 1 to 8 prices and 1 to 8 sections.' using errcode = '22023';
  end if;
  if p_layout->>'room' is not null
    and p_layout->>'room' not in ('concert', 'cinema', 'comedy', 'sports', 'auditorium') then
    raise exception 'Choose a room from the list.' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(kinds) with ordinality order by ordinality loop
    title := regexp_replace(coalesce(item.value->>'name', ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if length(title) not between 1 and 100 then
      raise exception 'Give every price a name of at most 100 characters.' using errcode = '22023';
    end if;
    if lower(title) = any(names) then raise exception 'Two prices have the same name.' using errcode = '22023'; end if;
    category := nullif(item.value->>'id', '')::uuid;
    if category is not null and (category = any(ids) or not exists (
      select 1 from public.event_ticket_categories where id = category and event_id = e.id
    )) then
      raise exception 'Choose ticket categories of this event.' using errcode = '22023';
    end if;
    ids := array_append(ids, category);
    names := names || lower(title);
    prices := prices || private.layout_number(item.value->'price_minor', 0, 1000000000, 'A price')::bigint;
  end loop;
  if exists (
    select 1 from public.event_ticket_categories where event_id = e.id and inventory_kind = 'general_admission'
      and lower(btrim(name)) = any(names) and not coalesce(id = any(array_remove(ids, null)), false)
  ) then
    raise exception 'Another ticket category of this event has that name.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.event_ticket_categories t
    where t.event_id = e.id and (t.inventory_kind = 'numbered' or t.id = any(array_remove(ids, null)))
      and (exists (select 1 from public.booking_items i where i.category_id = t.id)
        or exists (select 1 from private.waitlist_entries w where w.category_id = t.id))
  ) then
    raise exception 'Layout has reservation history and cannot be replaced' using errcode = 'PT409';
  end if;

  -- The old hall goes, with the categories that only it used. Nobody has ever
  -- held anything in them. What follows can still refuse and undo all of it.
  delete from public.event_seats where event_id = e.id;
  delete from public.event_ticket_categories
  where event_id = e.id and inventory_kind = 'numbered' and not (id = any(array_remove(ids, null)));
  select coalesce(max(position), 0) into place from public.event_ticket_categories where event_id = e.id;
  for i in 1..cardinality(ids) loop
    title := regexp_replace(kinds->(i - 1)->>'name', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if ids[i] is null then
      place := place + 1;
      insert into public.event_ticket_categories(event_id, name, price_minor, position, inventory_kind)
      values (e.id, title, prices[i], place, 'numbered') returning id into category;
      ids[i] := category;
    else
      update public.event_ticket_categories set name = title, price_minor = prices[i], inventory_kind = 'numbered'
      where id = ids[i];
    end if;
  end loop;

  sizes := array_fill(0, array[cardinality(ids)]);
  for item in select value, ordinality::integer as nr from jsonb_array_elements(parts) with ordinality order by ordinality loop
    title := regexp_replace(coalesce(item.value->>'name', ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if length(title) not between 1 and 40 or title ~ '[[:cntrl:]]' then
      raise exception 'Give every section a name of at most 40 characters.' using errcode = '22023';
    end if;
    if lower(title) = any(sections) then raise exception 'Two sections have the same name.' using errcode = '22023'; end if;
    sections := sections || lower(title);
    before := storey;
    storey := coalesce(item.value->>'level', 'floor');
    if storey not in ('floor', 'balcony') then
      raise exception 'A section is on the floor or on the balcony.' using errcode = '22023';
    end if;
    if (item.nr = 1 and storey = 'balcony') or (before = 'balcony' and storey = 'floor') then
      raise exception 'List the sections on the floor first, then the balcony.' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(item.value->'beside'), 'null') not in ('boolean', 'null') then
      raise exception 'Say whether a section stands beside another with true or false.' using errcode = '22023';
    end if;
    next_to := coalesce((item.value->>'beside')::boolean, false);
    if next_to and before is distinct from storey then
      raise exception 'A section can only stand beside one on the same level.' using errcode = '22023';
    end if;
    row_count := private.layout_number(item.value->'rows', 1, 26, 'Rows');
    column_count := private.layout_number(item.value->'columns', 1, 40, 'Seats per row');
    place := 1 + private.layout_number(item.value->'category', 0, cardinality(ids) - 1, 'The price of a section');

    if coalesce(jsonb_typeof(item.value->'aisles'), 'null') not in ('array', 'null') then
      raise exception 'List the seats that an aisle follows.' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct private.layout_number(x, 1, column_count - 1, 'An aisle')), '{}'::integer[])
    into gaps from jsonb_array_elements(case when jsonb_typeof(item.value->'aisles') = 'array' then item.value->'aisles' else '[]'::jsonb end) x;
    if cardinality(gaps) > 6 then raise exception 'A section can have up to 6 aisles.' using errcode = '22023'; end if;

    -- Sizes that a hall can be drawn with, whichever client made them.
    across := case when next_to then across else 0 end + column_count;
    if across > 48 then raise exception 'Up to 48 seats fit from one wall to the other.' using errcode = '22023'; end if;
    if before is distinct from storey then deep := 0; end if;
    if next_to then
      deep := deep + greatest(0, row_count - band);
      band := greatest(band, row_count);
    else
      deep := deep + row_count;
      band := row_count;
    end if;
    if deep > (case storey when 'floor' then 30 else 12 end) then
      raise exception 'Up to 30 rows fit on the floor, and 12 on the balcony.' using errcode = '22023';
    end if;
    total := total + row_count * column_count;
    if total > 600 then raise exception 'A hall can have up to 600 seats.' using errcode = '22023'; end if;

    accessible_seats := private.layout_labels(item.value->'accessible', row_count, column_count);
    blocked_seats := private.layout_labels(item.value->'blocked', row_count, column_count);
    sizes[place] := sizes[place] + row_count * column_count - cardinality(blocked_seats);
    insert into public.event_seats(event_id, category_id, section, section_index, level, beside, aisles,
      row_label, row_index, seat_number, columns, label, accessible, blocked)
    select e.id, ids[place], title, item.nr - 1, storey, next_to, gaps, chr(65 + r), r, c, column_count, seat.label,
      seat.label = any(accessible_seats), seat.label = any(blocked_seats)
    from generate_series(0, row_count - 1) r cross join generate_series(1, column_count) c
    cross join lateral (select chr(65 + r) || c::text as label) seat;
  end loop;
  if 0 = any(sizes) then raise exception 'Every price needs at least one seat for sale.' using errcode = '22023'; end if;

  -- Capacity is what the layout can sell.
  update public.event_ticket_categories t set capacity = sizes[array_position(ids, t.id)] where t.id = any(ids);
  update public.events set room = p_layout->>'room',
    status = case when status = 'published' then 'draft' else status end,
    version = version + 1, updated_at = clock_timestamp()
  where id = e.id;
  if e.status = 'published' then
    insert into public.event_reviews(event_id, actor_id, previous_status, new_status)
    values (e.id, auth.uid(), 'published', 'draft');
  end if;
  return private.seating_document(e.id);
end;
$$;

create function public.seating_layout(p_event uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.seating_layout(p_event) $$;
create function public.save_seating(p_event uuid, p_version integer, p_layout jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select private.save_seating(p_event, p_version, p_layout) $$;

-- ---- Blocked seats, sections and the room in what exists already ----

-- The last word on blocked seats, whichever function makes the booking.
create function private.refuse_blocked_seat() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.event_seats where id = new.seat_id and blocked) then
    raise exception 'A selected seat is unavailable' using errcode = 'PT409';
  end if;
  return new;
end;
$$;
create trigger refuse_blocked_seat before insert or update of seat_id on public.booking_items
for each row when (new.seat_id is not null) execute function private.refuse_blocked_seat();

create function private.taken_seats(p_session uuid, p_now timestamptz) returns setof uuid
language sql stable set search_path = '' as $$
  select distinct i.seat_id from public.bookings b join public.booking_items i on i.booking_id = b.id
  where b.session_id = p_session and b.state in ('pending', 'confirmed') and i.seat_id is not null
    and private.item_allocation(i, b, p_now) > 0
$$;

-- The most seats of one price that somebody could still get in one section.
create function private.most_free_seats(p_session uuid, p_category uuid, p_now timestamptz) returns integer
language sql stable set search_path = '' as $$
  select coalesce(max(section.free), 0)::integer from (
    select count(*) as free from public.event_seats st
    where st.category_id = p_category and not st.blocked
      and st.id not in (select t from private.taken_seats(p_session, p_now) t)
    group by st.section_index
  ) section
$$;

-- Seats for one waitlist entry: all in one section, or not enough. Accessible
-- seats go last, so they stay free for people who need them.
create or replace function private.free_seats(p_session uuid, p_category uuid, p_now timestamptz, p_limit integer)
returns uuid[] language sql stable set search_path = '' as $$
  with free as (
    select st.id, st.section_index, st.row_index, st.seat_number,
      count(*) over (partition by st.section_index) as found,
      row_number() over (partition by st.section_index
        order by st.accessible, st.row_index, st.seat_number, st.id) as place
    from public.event_seats st where st.category_id = p_category and not st.blocked
      and st.id not in (select t from private.taken_seats(p_session, p_now) t)
  )
  select coalesce(array_agg(free.id order by free.row_index, free.seat_number, free.id), '{}'::uuid[])
  from free where free.place <= p_limit and free.section_index = (
    select f.section_index from free f order by f.found >= p_limit desc, f.section_index limit 1
  )
$$;

-- The same queue as before. What is free is counted once for each price and
-- again after an offer, not once for each person who waits: this runs whenever
-- somebody looks at the seats.
create or replace function private.allocate_waitlist(p_session uuid, p_stamp timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  s public.event_sessions;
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
  select make_interval(mins => offer_minutes) into offer_duration from private.post_purchase_settings;
  for entry in
    select w.*, c.inventory_kind from private.waitlist_entries w
    join public.event_ticket_categories c on c.id = w.category_id
    where w.session_id = p_session and w.state = 'queued' and c.price_minor is not null
    order by w.created_at, w.id
  loop
    if not free ? entry.category_id::text then
      free := free || jsonb_build_object(entry.category_id, case when entry.inventory_kind = 'numbered'
        then private.most_free_seats(s.id, entry.category_id, p_stamp)
        else private.ga_remaining(s.id, entry.category_id, p_stamp) end);
    end if;
    if (free->>entry.category_id::text)::integer < entry.quantity then continue; end if;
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

create function private.layout_capacity(p_category uuid) returns integer
language sql stable set search_path = '' as $$
  -- assign_seating leaves the aisles empty, and its capacity to the host.
  select nullif(count(*), 0)::integer from public.event_seats
  where category_id = p_category and aisles is not null and not blocked
$$;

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
  if e.status <> 'published' then raise exception 'Event unavailable' using errcode = 'P0002'; end if;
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
          'available', s.canceled_at is null and not st.blocked and taken.id is null)
        -- Left out when they say nothing, because every visitor asks for this often.
        || case when st.level = 'balcony' then '{"level":"balcony"}'::jsonb else '{}'::jsonb end
        || case when st.accessible then '{"accessible":true}'::jsonb else '{}'::jsonb end
        || case when st.blocked then '{"blocked":true}'::jsonb else '{}'::jsonb end
        order by st.section_index, st.row_index, st.seat_number)
      from public.event_seats st left join private.taken_seats(s.id, stamp) taken(id) on taken.id = st.id
      where st.event_id = e.id
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'price_minor', t.price_minor,
        'kind', t.inventory_kind, 'remaining', case when t.inventory_kind = 'general_admission' then
          case when s.canceled_at is null then private.ga_remaining(s.id, t.id, stamp) else 0 end else null end)
        order by t.position, t.id)
      from public.event_ticket_categories t where t.event_id = e.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function private.guard_inventory_edit() returns trigger language plpgsql set search_path='' as $$
begin
 perform 1 from public.events where id=old.event_id for update;
 if tg_table_name='event_ticket_categories' then
  if new.event_id<>old.event_id or new.inventory_kind<>old.inventory_kind then
   if exists(select 1 from public.booking_items where category_id=old.id) then raise exception 'Category has reservations' using errcode='PT409'; end if;
  end if;
  if new.capacity is distinct from old.capacity then
   if (select count(*) from public.event_seats where category_id=old.id and not blocked)>coalesce(new.capacity,0) or exists(
    select 1 from public.booking_items i join public.bookings b on b.id=i.booking_id where i.category_id=old.id group by b.session_id having sum(private.item_allocation(i,b,clock_timestamp()))>coalesce(new.capacity,0)
   ) then raise exception 'Capacity is below allocated inventory' using errcode='PT409'; end if;
  end if;
 else
  if (new.canceled_at, new.operational_revision) is distinct from (old.canceled_at, old.operational_revision)
    or (new.starts_at, new.ends_at, new.event_id) is distinct from (old.starts_at, old.ends_at, old.event_id) and (
      old.canceled_at is not null or exists (
        select 1 from public.bookings b where b.session_id = old.id
          and private.allocated(b.state, b.expires_at, clock_timestamp())
      )
    ) then
    if not exists (
      select 1 from private.session_changes c join private.session_operations op on op.id = c.operation_id
      where c.session_id = old.id and c.revision = old.operational_revision + 1
        and new.operational_revision = c.revision and new.event_id = old.event_id
        and (c.old_start, c.old_end) is not distinct from (old.starts_at, old.ends_at)
        and ((op.action = 'reschedule' and new.canceled_at is null
              and (c.new_start, c.new_end) is not distinct from (new.starts_at, new.ends_at))
          or (op.action = 'cancel' and new.canceled_at = op.created_at
              and (new.starts_at, new.ends_at) is not distinct from (old.starts_at, old.ends_at)))
    ) then
      raise exception 'Use session operations to change an allocated or canceled session.' using errcode = 'PT409';
    end if;
  end if;
 end if;
 return new;
end; $$;

create or replace function private.create_reservation(p_session uuid,p_key uuid,p_seats uuid[],p_ga jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; s public.event_sessions; b public.bookings; canonical jsonb; ids uuid[]; item record; requested integer; used bigint; booking uuid; stamp timestamptz;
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
 if (select count(*) from public.event_seats st join public.event_ticket_categories t on t.id=st.category_id where st.id=any(ids) and st.event_id=e.id and not st.blocked and t.inventory_kind='numbered' and t.price_minor is not null)<>cardinality(ids) then raise exception 'Invalid seat selection' using errcode='22023'; end if;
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
  select * into c from public.event_ticket_categories where id = p_category and event_id = s.event_id and price_minor is not null;
  if not found then raise exception 'Category unavailable.' using errcode = 'P0002'; end if;
  perform private.expire_session_at(s.id, stamp);
  select * into w from private.waitlist_entries
  where customer_id = auth.uid() and session_id = s.id and category_id = c.id and state in ('queued', 'offered');
  if found then
    if w.quantity <> p_quantity then raise exception 'Leave your active entry before changing quantity.' using errcode = 'PT409'; end if;
    return private.waitlist_document(w);
  end if;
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
  select t.id, b.session_id, private.ticket_usable(b, s, t.status) as usable,
    -- Where to send the person. An admission without a seat has its category's name.
    jsonb_build_object('label', i.label, 'category_name', i.category_name) as whereto into ticket
  from public.tickets t join public.booking_items i on i.id = t.item_id
  join public.bookings b on b.id = i.booking_id join public.event_sessions s on s.id = b.session_id
  where t.code = credential and b.event_id = p_event and b.state = 'confirmed';
  if not found or not ticket.usable then return jsonb_build_object('status', 'invalid'); end if;
  if ticket.session_id <> p_session then return jsonb_build_object('status', 'wrong_session'); end if;

  insert into public.ticket_check_ins(ticket_id, session_id, operator_id)
  values (ticket.id, p_session, auth.uid()) on conflict (ticket_id) do nothing returning checked_in_at into checked;
  if found then return ticket.whereto || jsonb_build_object('status', 'accepted', 'checked_in_at', checked); end if;
  select checked_in_at into checked from public.ticket_check_ins where ticket_id = ticket.id;
  return ticket.whereto || jsonb_build_object('status', 'already_checked_in', 'checked_in_at', checked);
end;
$$;

create or replace function private.event_booking(p_event uuid) returns text
language sql stable security definer set search_path = '' as $$
  with open_sessions as (
    select s.id, s.event_id from public.event_sessions s
    where s.event_id = p_event and s.canceled_at is null and s.starts_at > now()
  )
  select case
    when not exists (select 1 from open_sessions) then 'closed'
    when exists (
      select 1 from open_sessions s join public.event_seats seat on seat.event_id = s.event_id
      where not seat.blocked and not exists (
        select 1 from public.booking_items i join public.bookings b on b.id = i.booking_id
        where i.seat_id = seat.id and b.session_id = s.id and private.item_allocation(i, b, now()) > 0
      )
    ) or exists (
      select 1 from open_sessions s join public.event_ticket_categories t on t.event_id = s.event_id
      where t.inventory_kind = 'general_admission' and private.ga_remaining(s.id, t.id, now()) > 0
    ) then 'open'
    else 'sold_out'
  end
  from public.events e where e.id = p_event and e.status = 'published'
$$;

-- The editor's own category is the first by position, and a laid out hall decides
-- its own capacity: a form that was open while the hall changed cannot undo that.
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
 update public.events set title=coalesce(btrim(p_data->>'title'),''),description=coalesce(btrim(p_data->>'description'),''),category=coalesce(p_data->>'category',''),
 status=case when old_status='published' then 'draft' else old_status end,version=case when p_id is null then 1 else version+1 end,updated_at=now() where id=e.id returning * into e;
 insert into public.event_venues(event_id,name,address,city) values(e.id,coalesce(btrim(p_data->>'venue_name'),''),coalesce(btrim(p_data->>'address'),''),coalesce(btrim(p_data->>'city'),''))
 on conflict(event_id) do update set name=excluded.name,address=excluded.address,city=excluded.city;
 -- Division 2 editor has one session/category; preserve their stable IDs.
 if exists(select 1 from public.event_sessions where event_id=e.id) then
  update public.event_sessions set starts_at=s,ends_at=en where id=(select id from public.event_sessions where event_id=e.id order by id limit 1);
 else insert into public.event_sessions(event_id,starts_at,ends_at) values(e.id,s,en); end if;
 if exists(select 1 from public.event_ticket_categories where event_id=e.id) then
  update public.event_ticket_categories set name=coalesce(btrim(p_data->>'ticket_name'),''),price_minor=price,capacity=coalesce(private.layout_capacity(id),cap) where id=(select id from public.event_ticket_categories where event_id=e.id order by position,id limit 1);
 else insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values(e.id,coalesce(btrim(p_data->>'ticket_name'),''),price,cap); end if;
 if poster is null then delete from public.event_posters where event_id=e.id;
 else insert into public.event_posters(event_id,path) values(e.id,poster) on conflict(event_id) do update set path=excluded.path; end if;
 if p_id is null or old_status<>e.status then
  insert into public.event_reviews(event_id,actor_id,previous_status,new_status) values(e.id,auth.uid(),case when p_id is null then null else old_status end,e.status);
 end if;
 return e;
end; $$;

-- As before, but the category that the event editor changes comes first.
create or replace view public.event_details with (security_invoker = true) as
select e.id, e.host_id, e.slug, e.title, e.description, e.category, e.organizer_name, e.status, e.version,
  e.created_at, e.updated_at,
  (select jsonb_build_object('name', v.name, 'address', v.address, 'city', v.city)
    from public.event_venues v where v.event_id = e.id) as venue,
  coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
      'canceled_at', s.canceled_at) order by s.id)
    from public.event_sessions s where s.event_id = e.id), '[]'::jsonb) as sessions,
  coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'price_minor', t.price_minor,
      'capacity', t.capacity) order by t.position, t.id)
    from public.event_ticket_categories t where t.event_id = e.id), '[]'::jsonb) as tickets,
  (select path from public.event_posters p where p.event_id = e.id) as poster,
  (select min(starts_at) from public.event_sessions s
    where s.event_id = e.id and s.canceled_at is null and s.ends_at > now()) as next_session,
  (select min(price_minor) from public.event_ticket_categories t where t.event_id = e.id) as starting_price
from public.events e;

-- Replaced functions keep their grants. New ones start with none.
revoke all on function
  private.room_of(public.events),
  private.layout_number(jsonb, integer, integer, text),
  private.layout_labels(jsonb, integer, integer),
  private.taken_seats(uuid, timestamptz),
  private.most_free_seats(uuid, uuid, timestamptz),
  private.layout_capacity(uuid),
  private.seating_document(uuid),
  private.refuse_blocked_seat(),
  private.seating_layout(uuid), public.seating_layout(uuid),
  private.save_seating(uuid, integer, jsonb), public.save_seating(uuid, integer, jsonb)
from public, anon, authenticated, service_role;
grant execute on function
  private.seating_layout(uuid), public.seating_layout(uuid),
  private.save_seating(uuid, integer, jsonb), public.save_seating(uuid, integer, jsonb)
to authenticated;

commit;
