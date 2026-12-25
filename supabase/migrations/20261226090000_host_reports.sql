-- F18: sales and attendance for the host of an event. Additive: it only reads.
-- The rules R1 to R8 are in docs/host-reports/PLAN.md.
begin;

-- Everything that happened to a ticket, one row each: it was sold, its refund
-- succeeded, or it was used at the door. Every number of a period is a sum over
-- these rows, so the totals, the days, the ticket types and the export agree.
-- p_from is included and p_until is not.
create function private.report_movements(
  p_host uuid, p_event uuid, p_session uuid, p_from timestamptz, p_until timestamptz
) returns table (
  at timestamptz, kind text, ticket_id uuid, event_id uuid, session_id uuid, category_id uuid,
  label text, admission_number integer, price_minor bigint, discount_minor bigint, amount_minor bigint
) language sql stable set search_path = '' as $$
  -- What was paid for one ticket: the same shares as in refund_options.
  select sold.confirmed_at, 'sale', sold.ticket_id, sold.event_id, sold.session_id, sold.category_id,
    sold.label, sold.admission_number, sold.price, sold.price - sold.paid, sold.paid
  from (
    select b.confirmed_at, t.id as ticket_id, b.event_id, b.session_id, i.category_id, i.label, t.admission_number,
      i.unit_price_minor as price,
      case when p.subtotal_minor > 0 then
        div(p.amount_minor::numeric * sum(i.unit_price_minor) over running, p.subtotal_minor)
        - div(p.amount_minor::numeric * (sum(i.unit_price_minor) over running - i.unit_price_minor), p.subtotal_minor)
        else 0 end::bigint as paid
    from public.events e join public.bookings b on b.event_id = e.id
    join public.booking_items i on i.booking_id = b.id join public.tickets t on t.item_id = i.id
    left join public.payment_attempts p on p.booking_id = b.id and p.state = 'succeeded'
    where e.host_id = p_host and (p_event is null or e.id = p_event) and (p_session is null or b.session_id = p_session)
      and b.state = 'confirmed' and b.confirmed_at >= p_from and b.confirmed_at < p_until
    window running as (partition by b.id order by i.id, t.admission_number rows unbounded preceding)
  ) sold
  union all
  -- When the money went back, not when somebody asked for it.
  select h.created_at, 'refund', t.id, b.event_id, b.session_id, i.category_id,
    i.label, t.admission_number, null, null, -ri.amount_minor
  from public.events e join public.bookings b on b.event_id = e.id
  join private.refunds r on r.booking_id = b.id and r.state = 'succeeded'
  join private.refund_history h on h.refund_id = r.id and h.state = 'succeeded'
  join private.refund_items ri on ri.refund_id = r.id
  join public.tickets t on t.id = ri.ticket_id join public.booking_items i on i.id = t.item_id
  where e.host_id = p_host and (p_event is null or e.id = p_event) and (p_session is null or b.session_id = p_session)
    and h.created_at >= p_from and h.created_at < p_until
  union all
  select ci.checked_in_at, 'check_in', t.id, b.event_id, b.session_id, i.category_id,
    i.label, t.admission_number, null, null, 0
  from public.events e join public.bookings b on b.event_id = e.id
  join public.booking_items i on i.booking_id = b.id join public.tickets t on t.item_id = i.id
  join public.ticket_check_ins ci on ci.ticket_id = t.id
  where e.host_id = p_host and (p_event is null or e.id = p_event) and (p_session is null or b.session_id = p_session)
    and t.status <> 'canceled' and ci.checked_in_at >= p_from and ci.checked_in_at < p_until
$$;

-- Who asks, and for what. The dates are Dhaka calendar days, both included.
create function private.report_scope(
  p_event uuid, p_session uuid, p_from date, p_to date, out starts timestamptz, out until timestamptz
) language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not private.approved_host() then
    raise exception 'Approved host access required.' using errcode = '42501';
  end if;
  -- The years keep out infinity, and the last day that has no day after it.
  if p_from is null or p_to is null or p_from < date '2000-01-01' or p_to > date '2999-12-31'
    or p_to < p_from or p_to - p_from > 365 or (p_session is not null and p_event is null) then
    raise exception 'Choose a period of at most 366 days.' using errcode = '22023';
  end if;
  if (p_event is not null and not exists (select 1 from public.events where id = p_event and host_id = auth.uid()))
    or (p_session is not null and not exists (
      select 1 from public.event_sessions where id = p_session and event_id = p_event)) then
    raise exception 'Event unavailable.' using errcode = 'P0002';
  end if;
  starts := p_from::timestamp at time zone 'Asia/Dhaka';
  until := (p_to + 1)::timestamp at time zone 'Asia/Dhaka';
end;
$$;

-- How full one session is at this moment. This is not about the period.
create function private.session_fill(s public.event_sessions, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'capacity', (select count(*) from public.event_seats st join public.event_ticket_categories c on c.id = st.category_id
        where st.event_id = s.event_id and c.inventory_kind = 'numbered' and not st.blocked)
      + (select coalesce(sum(c.capacity), 0) from public.event_ticket_categories c
        where c.event_id = s.event_id and c.inventory_kind = 'general_admission'),
    'remaining', (select count(*) from public.event_seats st join public.event_ticket_categories c on c.id = st.category_id
        where st.event_id = s.event_id and c.inventory_kind = 'numbered' and not st.blocked
          and st.id not in (select taken from private.taken_seats(s.id, p_now) taken))
      + (select coalesce(sum(private.ga_remaining(s.id, c.id, p_now)), 0) from public.event_ticket_categories c
        where c.event_id = s.event_id and c.inventory_kind = 'general_admission'),
    'held', (select coalesce(sum(i.quantity), 0) from public.bookings b join public.booking_items i on i.booking_id = b.id
      where b.session_id = s.id and b.state = 'pending' and b.expires_at > p_now),
    'sold', count(t.id) filter (where t.status <> 'canceled'),
    'refund_pending', count(t.id) filter (where t.status = 'refund_pending'),
    'attended', count(ci.ticket_id) filter (where t.status <> 'canceled'))
  from public.bookings b join public.booking_items i on i.booking_id = b.id join public.tickets t on t.item_id = i.id
  left join public.ticket_check_ins ci on ci.ticket_id = t.id
  where b.session_id = s.id and b.state = 'confirmed'
$$;

-- Stable on purpose: every query inside then sees the database at one moment.
create function private.host_report(p_event uuid, p_session uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  period record;
  stamp timestamptz := clock_timestamp();
  answer jsonb;
begin
  period := private.report_scope(p_event, p_session, p_from, p_to);
  with moves as materialized (
    select m.*, (m.at at time zone 'Asia/Dhaka')::date as day
    from private.report_movements(auth.uid(), p_event, p_session, period.starts, period.until) m
  ), sums as materialized (
    select day, event_id, session_id, category_id, grouping(day, event_id, session_id, category_id) as level,
      jsonb_build_object(
        'sold', count(*) filter (where kind = 'sale'),
        'gross_minor', coalesce(sum(price_minor), 0), 'discount_minor', coalesce(sum(discount_minor), 0),
        'paid_minor', coalesce(sum(amount_minor) filter (where kind = 'sale'), 0),
        'refunded', count(*) filter (where kind = 'refund'),
        'refunded_minor', -coalesce(sum(amount_minor) filter (where kind = 'refund'), 0),
        'net_minor', coalesce(sum(amount_minor), 0),
        'attended', count(*) filter (where kind = 'check_in')) as figures
    from moves group by grouping sets ((), (day), (event_id), (session_id), (category_id))
  )
  select jsonb_build_object(
    'event_id', p_event, 'session_id', p_session, 'from', p_from, 'to', p_to, 'generated_at', stamp,
    'totals', (select figures from sums where level = 15),
    -- Only days on which something happened. The page fills in the others.
    'days', coalesce((select jsonb_agg(figures || jsonb_build_object('day', day) order by day)
      from sums where level = 7), '[]'::jsonb),
    'events', case when p_event is null then coalesce((
      select jsonb_agg(sums.figures || jsonb_build_object('id', e.id, 'title', e.title) order by e.title, e.id)
      from sums join public.events e on e.id = sums.event_id where level = 11), '[]'::jsonb) end,
    'categories', case when p_event is not null then coalesce((
      select jsonb_agg(sums.figures || jsonb_build_object('id', c.id, 'name', c.name) order by c.position, c.id)
      from sums join public.event_ticket_categories c on c.id = sums.category_id where level = 14), '[]'::jsonb) end,
    'sessions', case when p_event is not null then coalesce((
      select jsonb_agg(coalesce(sums.figures, '{}'::jsonb) || jsonb_build_object('id', s.id, 'starts_at', s.starts_at,
        'canceled_at', s.canceled_at, 'now', private.session_fill(s, stamp)) order by s.starts_at, s.id)
      from public.event_sessions s left join sums on sums.level = 13 and sums.session_id = s.id
      where s.event_id = p_event and s.starts_at is not null and (p_session is null or s.id = p_session)), '[]'::jsonb) end,
    -- Asked for and not decided yet. It is in no total.
    'open_refunds', (
      select jsonb_build_object('tickets', count(*), 'amount_minor', coalesce(sum(ri.amount_minor), 0))
      from public.events e join public.bookings b on b.event_id = e.id
      join private.refunds r on r.booking_id = b.id and r.state in ('processing', 'uncertain')
      join private.refund_items ri on ri.refund_id = r.id
      where e.host_id = auth.uid() and (p_event is null or e.id = p_event) and (p_session is null or b.session_id = p_session)),
    -- What the filters offer: whatever has ever been published or sold.
    'choices', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'sessions', case when e.id = p_event then coalesce((
          select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'canceled_at', s.canceled_at)
            order by s.starts_at, s.id)
          from public.event_sessions s where s.event_id = e.id and s.starts_at is not null), '[]'::jsonb) end)
        order by e.title, e.id)
      from public.events e where e.host_id = auth.uid() and (e.status = 'published' or e.id = p_event
        or exists (select 1 from public.bookings b where b.event_id = e.id and b.state = 'confirmed'))), '[]'::jsonb)
  ) into answer;
  return answer;
end;
$$;

-- The rows behind the totals, for the export. No name, address, code or booking.
create function private.host_report_rows(p_event uuid, p_session uuid, p_from date, p_to date, p_page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  period record;
begin
  period := private.report_scope(p_event, p_session, p_from, p_to);
  return coalesce((
    select jsonb_agg(to_jsonb(page) - 'ticket_id' order by page.at, page.ticket_id, page.kind) from (
      select m.at, m.kind, m.ticket_id, e.title as event_title, s.starts_at, c.name as category_name,
        m.label, m.admission_number, m.price_minor, m.discount_minor, m.amount_minor
      from private.report_movements(auth.uid(), p_event, p_session, period.starts, period.until) m
      join public.events e on e.id = m.event_id join public.event_sessions s on s.id = m.session_id
      join public.event_ticket_categories c on c.id = m.category_id
      order by m.at, m.ticket_id, m.kind limit 5001 offset (greatest(1, least(coalesce(p_page, 1), 1000)) - 1) * 5000
    ) page), '[]'::jsonb);
end;
$$;

create function public.host_report(p_event uuid, p_session uuid, p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.host_report(p_event, p_session, p_from, p_to) $$;
create function public.host_report_rows(p_event uuid, p_session uuid, p_from date, p_to date, p_page integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.host_report_rows(p_event, p_session, p_from, p_to, p_page) $$;

-- A new function can be called by everybody until this.
revoke all on function
  private.report_movements(uuid, uuid, uuid, timestamptz, timestamptz), private.report_scope(uuid, uuid, date, date),
  private.session_fill(public.event_sessions, timestamptz),
  private.host_report(uuid, uuid, date, date), public.host_report(uuid, uuid, date, date),
  private.host_report_rows(uuid, uuid, date, date, integer), public.host_report_rows(uuid, uuid, date, date, integer)
from public, anon, authenticated, service_role;
grant execute on function
  private.host_report(uuid, uuid, date, date), public.host_report(uuid, uuid, date, date),
  private.host_report_rows(uuid, uuid, date, date, integer), public.host_report_rows(uuid, uuid, date, date, integer)
to authenticated;

commit;
