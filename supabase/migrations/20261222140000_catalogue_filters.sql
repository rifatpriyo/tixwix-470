-- F5: price, availability and date-range filters, and sorting, for the public
-- catalogue. Additive only. search_events is unchanged, so a site that runs
-- before this file is applied keeps working and hides the new controls.
begin;

-- Bookings are private, so visitors cannot count what is left. This reads them
-- and answers with one word. It takes no lock and expires nothing: a hold whose
-- time has run out already counts as free in item_allocation.
create function private.event_booking(p_event uuid) returns text
language sql stable security definer set search_path = '' as $$
  with open_sessions as (
    select s.id, s.event_id from public.event_sessions s
    where s.event_id = p_event and s.canceled_at is null and s.starts_at > now()
  )
  select case
    when not exists (select 1 from open_sessions) then 'closed'
    when exists (
      select 1 from open_sessions s join public.event_seats seat on seat.event_id = s.event_id
      where not exists (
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

-- Review history is private too. Only used to sort, never returned. The first
-- publication counts, so editing and republishing does not bump an event.
create function private.event_first_published(p_event uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select min(r.created_at) from public.event_reviews r join public.events e on e.id = r.event_id
  where e.id = p_event and e.status = 'published' and r.new_status = 'published'
$$;

revoke all on function private.event_booking(uuid), private.event_first_published(uuid)
from public, anon, authenticated;
grant execute on function private.event_booking(uuid), private.event_first_published(uuid)
to anon, authenticated;

-- Dates are Dhaka calendar days, both included. Prices are in paisa and match
-- when any ticket of the event costs that much. Unknown sorts mean "soonest".
create function public.browse_events(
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
        where t.event_id = d.id and (p_min is null or t.price_minor >= p_min)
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
revoke all on function public.browse_events(text, text, text, date, date, bigint, bigint, boolean, text, integer) from public;
grant execute on function public.browse_events(text, text, text, date, date, bigint, bigint, boolean, text, integer) to anon, authenticated;

commit;
