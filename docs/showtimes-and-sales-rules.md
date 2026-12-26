# Showtimes, halls and ticket sales rules (F3 and F4)

> F3: Overlapping sessions in the same auditorium are rejected; separate auditoriums remain bookable.
>
> F4: Expired early-bird tickets and purchases above the customer limit are rejected.

Both need one new database migration, `supabase/migrations/20261230090000_showtimes_and_sales_rules.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

## What F3 does

- In the event editor a host adds, changes and removes showtimes, 1 to 20 for each event. All of them use the same hall and the same ticket types.
- A showtime that somebody has held, booked or joined the waitlist for cannot be removed. Its time changes only under **Schedule and refund policy**, as before.
- A venue has an optional **Hall**, such as "Hall 2". Empty means the main hall. Two events are in the same hall when venue name, city and hall match; capital letters and extra spaces do not matter. The hall cannot change once there are confirmed bookings.
- Two showtimes in one hall cannot overlap, in one event or between events, also of different hosts. One may start exactly when another ends. Canceled showtimes do not count.
- Another event takes up its hall while it is published or has confirmed bookings.
- The database checks this when the host submits, when an administrator approves and when a session is rescheduled. The host reads which of their own showtimes conflict, and nothing about the other event.

## What F4 does

- A host adds, changes and removes ticket types, 1 to 8 for each event, each with a name, price and capacity. One with bookings or waitlist entries cannot be removed. The names, prices and seats of numbered seats stay in the seating editor.
- Every ticket type can have a start and an end of its sale. An early-bird ticket is a ticket type with its own price, capacity and end of sale.
- An event can have a limit of 1 to 20 tickets for each customer, over all its showtimes. Active holds count, and so do tickets they bought that are not canceled, also those they passed on. In a private event the limit of the invitation applies too.
- A purchase and a place on the waitlist follow both rules. An offer from the waitlist skips a ticket type that is not on sale and a customer who would go over the limit; they keep their place in the queue.
- A hold that was made in time can still be paid until it runs out.
- The event's page says "On sale from…", "Until…" or "Sale ended" beside each ticket type. The price on a card, the price filter and availability in Explore leave out ticket types whose sale has ended.

Everything is decided by comparing times in the query. Nothing runs in the background. The start belongs to the sale and the end does not. Times are in Asia/Dhaka on screen.

"Eligibility conditions" in the SRS are the invitations of [private events](private-events.md) (F22).

## What was decided on the way

- "Main hall" is the same as an empty hall.
- Events from before the migration stay valid, also when they overlap. They are checked the next time they are submitted, approved or rescheduled.
- Two showtimes that are both over do not conflict, so an old event can still be edited.
- A showtime that was rescheduled or canceled cannot be removed, because its history has to stay.
- The first ticket type keeps its name and price in the event editor, also with numbered seats, as before.
- Tickets, emails and reports show the venue without the hall. The hall is on the event's page and in the calendar file.

## What was tested

| What                                                                   | How                                                                                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| All rules, access to the new functions, and events from before         | `tests/database/showtimes-and-sales.test.ts` on an embedded PostgreSQL                                             |
| Two approvals for one hall at once, two purchases by one customer      | `tests/native/sales-rules.mjs` on a native PostgreSQL with parallel connections                                    |
| Dates, rows of the editor, messages, and demo events that do not clash | `tests/unit/showtimes-and-sales.test.ts`                                                                           |
| An event with two showtimes, and an early-bird ticket that has ended   | `tests/flow/showtimes-and-sales.spec.ts` in the real app                                                           |
| The states of the screens                                              | `/lab/editor-lists`, `/lab/event-sales` and two more, in `tests/lab/sales.spec.ts` and the scans for accessibility |
| A database without the migration                                       | `npm run test:flow:older`                                                                                          |

On 26 December 2026 the whole suite ran on this branch: lint, typecheck and the build are clean. `npm test` has 599 passes, `test:postgres` 66 checks, `test:lab` 987 passes and 11 skips for one kind of device only, `test:flow` 45 and `test:flow:older` 1, and `test:preview` passes. `test:e2e` has 61 passes and 1 skip, with a build that reads from the stand-in.

**Not tested:** hosted Supabase. The browser flows run on an embedded database behind a stand-in for Supabase.

## Try it

Stop any development server and run `npm run demo:local`. It prints the address of an event with two showtimes, an early-bird ticket whose sale has ended and a limit of four tickets. Sign in as `host@demo.test` to change it.

## Apply it to the hosted project

It adds columns and replaces the functions that save events and sell tickets, so changes to those wait for a moment. Do it in a quiet hour.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it.
2. **Check what is already applied,** in the SQL Editor:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   Every earlier migration has to be there, up to `20261229090000` ([payouts](host-payouts.md)). This one replaces functions that they made.

3. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261230090000', 'showtimes_and_sales_rules') on conflict do nothing;
   ```

4. **Check that the inner functions are closed.** This has to show `false` in every row:

   ```sql
   select p.oid::regprocedure as function, has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p
   where p.pronamespace = 'private'::regnamespace
     and p.proname in ('require_free_hall', 'require_sale', 'save_showtimes', 'save_ticket_types', 'save_seating_baseline')
   order by 1;
   ```

5. **Look for live events that overlap already.** They stay as they are, and their hosts should hear about it. Any row is a pair of events:

   ```sql
   select a.event_id, b.event_id, a.starts_at, b.starts_at
   from public.event_sessions a
   join public.event_sessions b on a.id < b.id and a.starts_at < b.ends_at and b.starts_at < a.ends_at
   join public.event_venues v on v.event_id = a.event_id
   join public.event_venues w on w.event_id = b.event_id and private.hall_key(v) = private.hall_key(w)
   join public.events e on e.id = a.event_id and e.status = 'published'
   join public.events f on f.id = b.event_id and f.status = 'published'
   where a.canceled_at is null and b.canceled_at is null and a.ends_at > now() and b.ends_at > now();
   ```

6. **Try it.** Make an event with two showtimes that overlap and submit it: the editor says which. Give one another time, add a ticket type whose sale has ended, and have it approved. Its page says "Sale ended".

The site needs no new settings. If the editor has no "Add a showtime" after a minute, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Until it is applied

The editor has one showtime and one ticket type, without a hall, sale dates or a limit, and everything works as before. The order of the site and the migration does not matter.
