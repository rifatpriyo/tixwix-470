-- F22: private events with invited guests. The note for the owner is
-- docs/private-events.md. Every event that exists already stays public.
begin;

alter table public.events add column visibility text not null default 'public'
  check (visibility in ('public', 'private'));

-- One row for each address and event. Inviting somebody again after they
-- declined, or after the time was over, starts the same row anew.
create table private.event_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  -- The invitation is for whoever has confirmed this address, now or later.
  email text not null check (email = lower(btrim(email)) and length(email) between 3 and 254),
  ticket_limit integer not null check (ticket_limit between 1 and 20),
  reply_by timestamptz not null,
  -- "Expired" is not stored: it is an open one whose time is over.
  state text not null default 'open' check (state in ('open', 'accepted', 'declined', 'withdrawn')),
  -- Who answered it.
  guest_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  answered_at timestamptz,
  unique (event_id, email)
);
create index event_invitations_email on private.event_invitations(email);
revoke all on private.event_invitations from public, anon, authenticated, service_role;

-- An invitation that takes up places and lets its guest see the event.
create function private.invitation_live(i private.event_invitations, p_now timestamptz) returns boolean
language sql immutable set search_path = '' as $$
  select i.state = 'accepted' or (i.state = 'open' and i.reply_by > p_now)
$$;

-- The caller's own invitation to an event, whatever became of it.
create function private.own_invitation(p_event uuid) returns private.event_invitations
language sql stable set search_path = '' as $$
  select i.* from private.event_invitations i
  where i.event_id = p_event and i.email = private.confirmed_email()
    and (i.guest_id is null or i.guest_id = auth.uid())
$$;

create function private.invited(p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.invitation_live(private.own_invitation(p_event), now()), false)
$$;

-- For the functions that read past the policies below. They check the status.
create function private.may_see_event(e public.events) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(e.visibility = 'public' or private.invited(e.id) or public.has_role('admin')
    or (e.host_id = auth.uid() and private.approved_host()), false)
$$;

-- Places in one session, times the sessions that take place.
create function private.event_places(p_event uuid) returns bigint
language sql stable set search_path = '' as $$
  select ((select count(*) from public.event_seats st join public.event_ticket_categories c on c.id = st.category_id
      where st.event_id = p_event and c.inventory_kind = 'numbered' and not st.blocked)
    + (select coalesce(sum(c.capacity), 0) from public.event_ticket_categories c
      where c.event_id = p_event and c.inventory_kind = 'general_admission'))
    * (select count(*) from public.event_sessions s where s.event_id = p_event and s.canceled_at is null)
$$;
create function private.promised_places(p_event uuid, p_now timestamptz) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(i.ticket_limit), 0) from private.event_invitations i
  where i.event_id = p_event and private.invitation_live(i, p_now)
$$;

-- Active holds, and tickets that this person bought and that are not canceled.
create function private.guest_tickets(p_event uuid, p_guest uuid, p_now timestamptz) returns integer
language sql stable set search_path = '' as $$
  select coalesce(sum(private.item_allocation(i, b, p_now)), 0)::integer
  from public.bookings b join public.booking_items i on i.booking_id = b.id
  where b.event_id = p_event and b.customer_id = p_guest
$$;

create function private.invitation_document(i private.event_invitations, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', i.id, 'email', i.email, 'ticket_limit', i.ticket_limit, 'reply_by', i.reply_by,
    'state', case when i.state = 'open' and i.reply_by <= p_now then 'expired' else i.state end,
    'answered_at', i.answered_at, 'used', private.guest_tickets(i.event_id, i.guest_id, p_now))
$$;

-- For the host: who is invited, what they said, and how many places are left.
create function private.event_guests(p_event uuid, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  e public.events := private.owned_operational_event(p_event);
begin
  return jsonb_build_object('places', private.event_places(e.id), 'promised', private.promised_places(e.id, now()),
    'guests', coalesce((
      select jsonb_agg(private.invitation_document(page.i, now()) order by (page.i).created_at desc, (page.i).id) from (
        select i from private.event_invitations i where i.event_id = e.id
        order by i.created_at desc, i.id limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
      ) page), '[]'::jsonb));
end;
$$;

create function private.invite_guest(p_event uuid, p_email text, p_limit integer, p_reply_by timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events := private.owned_operational_event(p_event);
  address text := lower(btrim(coalesce(p_email, '')));
  stamp timestamptz;
  i private.event_invitations;
  free bigint;
begin
  if length(address) not between 3 and 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_limit is null or p_limit not between 1 and 20 or p_reply_by is null or p_reply_by >= timestamptz '3000-01-01' then
    raise exception 'Enter an email address, 1 to 20 tickets and a time to reply by.' using errcode = '22023';
  end if;
  -- Everything about the places of an event waits for its row.
  select * into e from public.events where id = p_event for update;
  stamp := clock_timestamp();
  if p_reply_by <= stamp then raise exception 'Choose a time to reply by that is still to come.' using errcode = '22023'; end if;
  if e.visibility <> 'private' then
    raise exception 'This event is public. Only a private event has a guest list.' using errcode = 'PT409';
  end if;
  select * into i from private.event_invitations where event_id = e.id and email = address;
  if found and private.invitation_live(i, stamp) then
    raise exception 'This address already has an invitation. Withdraw it first to change it.' using errcode = 'PT409';
  end if;
  free := greatest(0, private.event_places(e.id) - private.promised_places(e.id, stamp));
  if p_limit > free then
    raise exception 'Not enough places: % left to give away.', free using errcode = 'PT409';
  end if;
  insert into private.event_invitations(event_id, email, ticket_limit, reply_by, created_at)
  values (e.id, address, p_limit, p_reply_by, stamp)
  on conflict (event_id, email) do update set ticket_limit = excluded.ticket_limit, reply_by = excluded.reply_by,
    created_at = excluded.created_at, state = 'open', guest_id = null, answered_at = null
  returning * into i;
  return private.invitation_document(i, stamp);
end;
$$;

create function private.withdraw_invitation(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i private.event_invitations;
  stamp timestamptz;
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  select x.* into i from private.event_invitations x join public.events e on e.id = x.event_id
  where x.id = p_id and e.host_id = auth.uid();
  if not found then raise exception 'Invitation unavailable.' using errcode = 'P0002'; end if;
  perform 1 from public.events where id = i.event_id for update;
  select * into i from private.event_invitations where id = p_id;
  stamp := clock_timestamp();
  if i.state = 'withdrawn' then return private.invitation_document(i, stamp); end if;
  if not private.invitation_live(i, stamp) then
    raise exception 'This invitation is not open any more, so there is nothing to withdraw.' using errcode = 'PT409';
  end if;
  if private.guest_tickets(i.event_id, i.guest_id, stamp) > 0 then
    raise exception 'This guest is holding or has bought tickets, so the invitation has to stay.' using errcode = 'PT409';
  end if;
  update private.event_invitations set state = 'withdrawn' where id = i.id returning * into i;
  return private.invitation_document(i, stamp);
end;
$$;

-- The caller's own invitation, while it counts. Null for everybody else.
create function private.my_invitation(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i private.event_invitations;
begin
  if auth.uid() is null then raise exception 'Sign in to see your invitation.' using errcode = '42501'; end if;
  i := private.own_invitation(p_event);
  return case when private.invitation_live(i, now()) then private.invitation_document(i, now()) end;
end;
$$;

create function private.respond_to_invitation(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  i private.event_invitations;
  answer text := case p_action when 'accept' then 'accepted' when 'decline' then 'declined' end;
  stamp timestamptz;
begin
  perform private.require_customer();
  if answer is null then raise exception 'Accept or decline.' using errcode = '22023'; end if;
  select * into i from private.event_invitations where id = p_id;
  -- The same answer for an invitation of somebody else as for none.
  if not found or (private.own_invitation(i.event_id)).id is distinct from i.id then
    raise exception 'Invitation unavailable.' using errcode = 'P0002';
  end if;
  perform 1 from public.events where id = i.event_id for update;
  select * into i from private.event_invitations where id = p_id;
  stamp := clock_timestamp();
  if i.state = 'withdrawn' then
    raise exception 'The host withdrew this invitation.' using errcode = 'PT409';
  elsif i.state <> 'open' then
    if i.state = answer and i.guest_id = auth.uid() then return private.invitation_document(i, stamp); end if;
    raise exception 'This invitation has already been answered.' using errcode = 'PT409';
  elsif i.reply_by <= stamp then
    raise exception 'The time to reply is over. Ask the host for a new invitation.' using errcode = 'PT409';
  end if;
  update private.event_invitations set state = answer, guest_id = auth.uid(), answered_at = stamp
  where id = i.id returning * into i;
  return private.invitation_document(i, stamp);
end;
$$;

-- Who sees a private event: its host and administrators by events_managers,
-- which stays as it is, and its guests by the new policy. The tables of venues,
-- sessions, tickets and posters follow the event.
alter policy events_public on public.events using (status = 'published' and visibility = 'public');
create policy events_guests on public.events for select to authenticated
  using (status = 'published' and visibility = 'private' and private.invited(id));

alter policy event_poster_public_download on storage.objects using (bucket_id = 'event-posters' and
  exists (select 1 from public.event_posters p join public.events e on e.id = p.event_id
    where p.path = name and e.status = 'published' and e.visibility = 'public'));
create policy event_poster_guest_download on storage.objects for select to authenticated using (bucket_id = 'event-posters' and
  exists (select 1 from public.event_posters p join public.events e on e.id = p.event_id
    where p.path = name and e.status = 'published' and e.visibility = 'private' and private.invited(e.id)));

-- What follows replaces functions that were created earlier. Each is the newest
-- one with only the lines about private events added.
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
  from public.events e where e.id = p_event and e.status = 'published' and private.may_see_event(e)
$$;

create or replace function private.event_first_published(p_event uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select min(r.created_at) from public.event_reviews r join public.events e on e.id = r.event_id
  where e.id = p_event and e.status = 'published' and private.may_see_event(e) and r.new_status = 'published'
$$;

create or replace function private.my_visits(p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_customer();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'event_id', v.event_id, 'event_title', v.event_title, 'venue_name', v.venue_name, 'starts_at', v.starts_at,
      'slug', v.slug, 'review', case when r.id is not null then private.own_rating(r) end
    ) order by v.over_at desc, v.event_id)
    from (
      select x.*, case when e.status = 'published' and private.may_see_event(e) then e.slug end as slug
      from private.visits(auth.uid()) x join public.events e on e.id = x.event_id
      where x.over_at <= clock_timestamp() and e.host_id <> auth.uid()
      order by x.over_at desc, x.event_id limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
    ) v left join private.ratings r on r.event_id = v.event_id and r.author_id = auth.uid()), '[]'::jsonb);
end;
$$;

create or replace function private.event_ratings(p_event uuid, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  host uuid;
begin
  select e.host_id into host from public.events e where e.id = p_event and e.status = 'published' and private.may_see_event(e);
  if not found then raise exception 'Event unavailable.' using errcode = 'P0002'; end if;
  return (
    select jsonb_build_object(
      'count', count(*), 'average', round(avg(stars), 1),
      'spread', jsonb_build_array(count(*) filter (where stars = 1), count(*) filter (where stars = 2),
        count(*) filter (where stars = 3), count(*) filter (where stars = 4), count(*) filter (where stars = 5)))
    from private.ratings where event_id = p_event and hidden_reason is null
  ) || jsonb_build_object(
    'organizer', (select jsonb_build_object('count', count(*), 'average', round(avg(r.stars), 1))
      from private.ratings r join public.events e on e.id = r.event_id
      -- Also of events that are not public now. Otherwise a host could take an old
      -- event back to a draft to lose its bad reviews.
      where e.host_id = host and r.hidden_reason is null),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', page.id, 'stars', page.stars, 'body', page.body,
        'name', page.name, 'created_at', date_trunc('month', page.created_at at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka',
        'edited', page.edited) order by page.created_at desc, page.id) from (
      select r.id, r.stars, r.body, nullif(p.display_name, '') as name, r.created_at, r.version > 1 as edited
      from private.ratings r left join public.profiles p on p.id = r.author_id
      where r.event_id = p_event and r.hidden_reason is null
      order by r.created_at desc, r.id limit 11 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 10
    ) page), '[]'::jsonb));
end;
$$;

create or replace function private.report_rating(p_id uuid, p_reason text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r private.ratings;
begin
  if auth.uid() is null then raise exception 'Sign in to report a review.' using errcode = '42501'; end if;
  if p_reason is null or p_reason not in ('offensive', 'private', 'spam', 'other')
    or length(btrim(coalesce(p_note, ''))) > 500 then
    raise exception 'Choose a reason.' using errcode = '22023';
  end if;
  select x.* into r from private.ratings x join public.events e on e.id = x.event_id and e.status = 'published'
    and private.may_see_event(e)
  where x.id = p_id and x.hidden_reason is null for share of x;
  if not found then raise exception 'Review unavailable.' using errcode = 'P0002'; end if;
  if r.author_id = auth.uid() then raise exception 'This is your own review.' using errcode = 'PT409'; end if;
  insert into private.rating_reports(rating_id, reporter_id, version, reason, note)
  values (r.id, auth.uid(), r.version, p_reason, btrim(coalesce(p_note, '')))
  on conflict (rating_id, reporter_id) do update
    set version = excluded.version, reason = excluded.reason, note = excluded.note, created_at = clock_timestamp();
  -- Whether anybody else reported it, or an administrator kept it, is not theirs to know.
  return jsonb_build_object('reported', true);
end;
$$;

-- The invitation and its limit are checked under the event's lock, so two
-- requests of one guest cannot both take the last ticket.
create or replace function private.create_reservation(p_session uuid,p_key uuid,p_seats uuid[],p_ga jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events; s public.event_sessions; b public.bookings; canonical jsonb; ids uuid[]; item record; requested integer; used bigint; booking uuid; stamp timestamptz;
 guest private.event_invitations; mine integer;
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
 if e.visibility='private' then
  guest:=private.own_invitation(e.id);
  if guest.state is distinct from 'accepted' then raise exception 'This event is private. Only guests who accepted an invitation can buy tickets.' using errcode='PT409'; end if;
  requested:=cardinality(ids)+coalesce((select sum((x->>'quantity')::integer) from jsonb_array_elements(p_ga) x),0);
  mine:=private.guest_tickets(e.id,auth.uid(),stamp);
  if mine+requested>guest.ticket_limit then
   raise exception 'This is over your limit. Your invitation is for % and you have % already.',case guest.ticket_limit when 1 then '1 ticket' else guest.ticket_limit||' tickets' end,mine using errcode='PT409';
  end if;
 end if;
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

-- An offer from the waitlist makes a hold without create_reservation.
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

-- The editor may send the visibility too. Without it, nothing changes.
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
 update public.events set visibility=coalesce(p_data->>'visibility',visibility),title=coalesce(btrim(p_data->>'title'),''),description=coalesce(btrim(p_data->>'description'),''),category=coalesce(p_data->>'category',''),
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
  (select min(price_minor) from public.event_ticket_categories t where t.event_id = e.id) as starting_price,
  e.visibility
from public.events e;

create function public.event_guests(p_event uuid, p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.event_guests(p_event, p_page) $$;
create function public.invite_guest(p_event uuid, p_email text, p_limit integer, p_reply_by timestamptz) returns jsonb
language sql security invoker set search_path = '' as $$ select private.invite_guest(p_event, p_email, p_limit, p_reply_by) $$;
create function public.withdraw_invitation(p_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select private.withdraw_invitation(p_id) $$;
create function public.my_invitation(p_event uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.my_invitation(p_event) $$;
create function public.respond_to_invitation(p_id uuid, p_action text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.respond_to_invitation(p_id, p_action) $$;

-- A new function can be called by everybody until this. Replaced ones keep their grants.
revoke all on function
  private.invitation_live(private.event_invitations, timestamptz), private.own_invitation(uuid), private.invited(uuid),
  private.may_see_event(public.events), private.event_places(uuid), private.promised_places(uuid, timestamptz),
  private.guest_tickets(uuid, uuid, timestamptz), private.invitation_document(private.event_invitations, timestamptz),
  private.event_guests(uuid, integer), public.event_guests(uuid, integer),
  private.invite_guest(uuid, text, integer, timestamptz), public.invite_guest(uuid, text, integer, timestamptz),
  private.withdraw_invitation(uuid), public.withdraw_invitation(uuid),
  private.my_invitation(uuid), public.my_invitation(uuid),
  private.respond_to_invitation(uuid, text), public.respond_to_invitation(uuid, text)
from public, anon, authenticated, service_role;
grant execute on function
  -- The policies call it as the person who asks.
  private.invited(uuid),
  private.event_guests(uuid, integer), public.event_guests(uuid, integer),
  private.invite_guest(uuid, text, integer, timestamptz), public.invite_guest(uuid, text, integer, timestamptz),
  private.withdraw_invitation(uuid), public.withdraw_invitation(uuid),
  private.my_invitation(uuid), public.my_invitation(uuid),
  private.respond_to_invitation(uuid, text), public.respond_to_invitation(uuid, text)
to authenticated;

commit;
