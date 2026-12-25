-- F24: somebody who was let in at the door reviews the event, once. It only adds.
-- The rules R1 to R9 are in docs/attendee-reviews/PLAN.md.
-- "event_reviews" already means moderation of a listing, so these are "ratings".
begin;

create table private.ratings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  author_id uuid not null references auth.users(id),
  -- The used ticket that proves the visit.
  ticket_id uuid not null references public.tickets(id),
  stars integer not null check (stars between 1 and 5),
  body text not null default '' check (length(body) <= 1000 and body = btrim(body)),
  -- Goes up with every change, so that an administrator decides about what they read.
  version integer not null default 1,
  hidden_reason text check (length(hidden_reason) between 1 and 500),
  -- The newest version that an administrator has looked at.
  decided_version integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (event_id, author_id)
);
create index ratings_recent on private.ratings(event_id, created_at desc, id);
create index ratings_author on private.ratings(author_id);

create table private.rating_reports (
  rating_id uuid not null references private.ratings(id),
  reporter_id uuid not null references auth.users(id),
  -- What the reporter read. A decision about that version answers the report.
  version integer not null,
  reason text not null check (reason in ('offensive', 'private', 'spam', 'other')),
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default clock_timestamp(),
  primary key (rating_id, reporter_id)
);

create table private.rating_decisions (
  id bigint generated always as identity primary key,
  rating_id uuid not null references private.ratings(id),
  admin_id uuid not null references auth.users(id),
  action text not null check (action in ('hide', 'keep', 'restore')),
  note text not null default '',
  -- What the decision was about, because the author can change it later.
  version integer not null, stars integer not null, body text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index rating_decisions_rating on private.rating_decisions(rating_id, id);
revoke all on private.ratings, private.rating_reports, private.rating_decisions
  from public, anon, authenticated, service_role;

-- The used tickets of one person. A ticket that was passed on is its holder's.
create function private.visits(p_user uuid) returns table (
  event_id uuid, ticket_id uuid, starts_at timestamptz, over_at timestamptz, event_title text, venue_name text
) language sql stable set search_path = '' as $$
  select distinct on (b.event_id) b.event_id, t.id, s.starts_at, coalesce(s.ends_at, s.starts_at),
    b.confirmed_event_title, b.confirmed_venue
  -- Two lists, so that each finds its tickets by an index.
  from (
    select x.id from public.tickets x where x.holder_id = p_user
    union all
    select x.id from public.bookings o join public.booking_items n on n.booking_id = o.id
      join public.tickets x on x.item_id = n.id
    where o.customer_id = p_user and x.holder_id is null
  ) mine join public.tickets t on t.id = mine.id
  join public.ticket_check_ins ci on ci.ticket_id = t.id
  join public.booking_items i on i.id = t.item_id join public.bookings b on b.id = i.booking_id
  join public.event_sessions s on s.id = b.session_id
  where b.state = 'confirmed' and t.status = 'valid' and s.canceled_at is null
  -- Of several sessions, the one that is over first opens the review.
  order by b.event_id, coalesce(s.ends_at, s.starts_at), t.id
$$;

create function private.own_rating(r private.ratings) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'stars', r.stars, 'body', r.body, 'created_at', r.created_at,
    'updated_at', r.updated_at, 'hidden_reason', r.hidden_reason)
$$;

-- Events that this person has been to, with their review where there is one.
create function private.my_visits(p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_customer();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'event_id', v.event_id, 'event_title', v.event_title, 'venue_name', v.venue_name, 'starts_at', v.starts_at,
      'slug', v.slug, 'review', case when r.id is not null then private.own_rating(r) end
    ) order by v.over_at desc, v.event_id)
    from (
      select x.*, case when e.status = 'published' then e.slug end as slug
      from private.visits(auth.uid()) x join public.events e on e.id = x.event_id
      where x.over_at <= clock_timestamp() and e.host_id <> auth.uid()
      order by x.over_at desc, x.event_id limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
    ) v left join private.ratings r on r.event_id = v.event_id and r.author_id = auth.uid()), '[]'::jsonb);
end;
$$;

create function private.save_rating(p_event uuid, p_stars integer, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  visit record;
  r private.ratings;
  words text := btrim(coalesce(p_body, ''), E' \t\r\n');
begin
  perform private.require_customer();
  if p_event is null or p_stars is null or p_stars not between 1 and 5 or length(words) > 1000 then
    raise exception 'Choose 1 to 5 stars and write at most 1000 characters.' using errcode = '22023';
  end if;
  if exists (select 1 from public.events where id = p_event and host_id = auth.uid()) then
    raise exception 'You cannot review your own event.' using errcode = 'PT409';
  end if;
  select * into visit from private.visits(auth.uid()) v where v.event_id = p_event;
  -- The same answer for an event that does not exist, so nothing leaks.
  if not found then
    raise exception 'Only people who were let in at the door can review this event.' using errcode = 'PT409';
  end if;
  if visit.over_at > clock_timestamp() then
    raise exception 'You can review this event when it is over.' using errcode = 'PT409';
  end if;
  insert into private.ratings as mine (event_id, author_id, ticket_id, stars, body)
  values (p_event, auth.uid(), visit.ticket_id, p_stars, words)
  on conflict (event_id, author_id) do update
    set stars = excluded.stars, body = excluded.body, version = mine.version + 1, updated_at = clock_timestamp()
    where (mine.stars, mine.body) is distinct from (excluded.stars, excluded.body)
  returning * into r;
  -- Saved again without a change: nothing to do.
  if r.id is null then select * into r from private.ratings where event_id = p_event and author_id = auth.uid(); end if;
  return private.own_rating(r);
end;
$$;

-- What everybody can read. No id of a person, ticket or booking, and of the day
-- only the month: with the day, a host could tell who wrote it.
create function private.event_ratings(p_event uuid, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  host uuid;
begin
  select host_id into host from public.events where id = p_event and status = 'published';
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

create function private.report_rating(p_id uuid, p_reason text, p_note text) returns jsonb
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

create function private.rating_case(r private.ratings) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'version', r.version, 'stars', r.stars, 'body', r.body,
    'name', nullif(p.display_name, ''), 'event_id', e.id, 'event_title', e.title,
    'created_at', r.created_at, 'updated_at', r.updated_at, 'hidden_reason', r.hidden_reason,
    'waiting', case when r.hidden_reason is null then exists (
        select 1 from private.rating_reports q where q.rating_id = r.id and q.version > r.decided_version)
      else r.version > r.decided_version end,
    'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', q.reason, 'note', q.note,
        'created_at', q.created_at) order by q.created_at)
      from private.rating_reports q where q.rating_id = r.id and q.version > r.decided_version), '[]'::jsonb),
    'decisions', coalesce((select jsonb_agg(jsonb_build_object('action', d.action, 'note', d.note, 'stars', d.stars,
        'body', d.body, 'created_at', d.created_at) order by d.id desc)
      from private.rating_decisions d where d.rating_id = r.id), '[]'::jsonb))
  from public.events e left join public.profiles p on p.id = r.author_id where e.id = r.event_id
$$;

-- 'waiting': reported and not looked at, or hidden and changed since. 'hidden': all that are hidden.
create function private.rating_queue(p_list text, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(private.rating_case(page.r) order by (page.r).updated_at, (page.r).id) from (
    select r from private.ratings r
    where case when p_list = 'hidden' then r.hidden_reason is not null
      else (r.hidden_reason is not null and r.version > r.decided_version) or (r.hidden_reason is null and exists (
        select 1 from private.rating_reports q where q.rating_id = r.id and q.version > r.decided_version)) end
    order by r.updated_at, r.id limit 26 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 25
  ) page), '[]'::jsonb);
end;
$$;

create function private.decide_rating(p_id uuid, p_version integer, p_action text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r private.ratings;
  why text := btrim(coalesce(p_note, ''));
begin
  perform private.require_admin();
  if p_action is null or p_action not in ('hide', 'keep', 'restore') or length(why) > 500
    or (p_action = 'hide' and why = '') then
    raise exception 'Choose what to do, and give a reason for hiding.' using errcode = '22023';
  end if;
  select * into r from private.ratings where id = p_id for update;
  if not found then raise exception 'Review unavailable.' using errcode = 'P0002'; end if;
  if r.version is distinct from p_version then
    raise exception 'The author changed this review. Read it again.' using errcode = 'PT409';
  end if;
  if r.author_id = auth.uid()
    or exists (select 1 from public.events where id = r.event_id and host_id = auth.uid()) then
    raise exception 'Another administrator has to decide about your own event or review.' using errcode = 'PT409';
  end if;
  -- One that is hidden can be shown again at any time. Everything else is decided
  -- once for each version, and a hidden one that was changed can be hidden again.
  if (p_action = 'restore' and r.hidden_reason is null) or (p_action = 'keep' and r.hidden_reason is not null)
    or (p_action <> 'restore' and r.decided_version = r.version) then
    raise exception 'Another administrator has already decided.' using errcode = 'PT409';
  end if;
  update private.ratings set decided_version = version, hidden_reason = case when p_action = 'hide' then why end
  where id = r.id returning * into r;
  insert into private.rating_decisions(rating_id, admin_id, action, note, version, stars, body)
  values (r.id, auth.uid(), p_action, why, r.version, r.stars, r.body);
  return private.rating_case(r);
end;
$$;

create function public.my_visits(p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.my_visits(p_page) $$;
create function public.save_rating(p_event uuid, p_stars integer, p_body text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.save_rating(p_event, p_stars, p_body) $$;
create function public.event_ratings(p_event uuid, p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.event_ratings(p_event, p_page) $$;
create function public.report_rating(p_id uuid, p_reason text, p_note text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.report_rating(p_id, p_reason, p_note) $$;
create function public.rating_queue(p_list text, p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.rating_queue(p_list, p_page) $$;
create function public.decide_rating(p_id uuid, p_version integer, p_action text, p_note text) returns jsonb
language sql security invoker set search_path = '' as $$ select private.decide_rating(p_id, p_version, p_action, p_note) $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.visits(uuid), private.own_rating(private.ratings), private.rating_case(private.ratings),
  private.my_visits(integer), public.my_visits(integer),
  private.save_rating(uuid, integer, text), public.save_rating(uuid, integer, text),
  private.event_ratings(uuid, integer), public.event_ratings(uuid, integer),
  private.report_rating(uuid, text, text), public.report_rating(uuid, text, text),
  private.rating_queue(text, integer), public.rating_queue(text, integer),
  private.decide_rating(uuid, integer, text, text), public.decide_rating(uuid, integer, text, text)
from public, anon, authenticated, service_role;
grant execute on function
  private.my_visits(integer), public.my_visits(integer),
  private.save_rating(uuid, integer, text), public.save_rating(uuid, integer, text),
  private.report_rating(uuid, text, text), public.report_rating(uuid, text, text),
  private.rating_queue(text, integer), public.rating_queue(text, integer),
  private.decide_rating(uuid, integer, text, text), public.decide_rating(uuid, integer, text, text)
to authenticated;
grant execute on function private.event_ratings(uuid, integer), public.event_ratings(uuid, integer) to anon, authenticated;

commit;
