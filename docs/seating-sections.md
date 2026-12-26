# Halls with sections: a note for the owner

This finishes requirement F2. It needs one new database migration, `supabase/migrations/20261223090000_seating_sections.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

## What it changes

- An event can have up to 8 sections, each on the floor or a balcony, with up to 8 prices and 600 seats in total. A section has at most 26 rows of 40 seats, with up to 6 aisles.
- A seat can be marked as accessible, or blocked. The database refuses to sell, hold or offer a blocked seat.
- The host chooses the room for the 3D hall: concert hall, cinema, comedy club, sports stand or auditorium. If nothing is chosen, it follows the event's category, as before.
- Capacity comes from the layout: seats that are not blocked.
- At the door, the answer also names the section and seat.

The rules for saving a layout are the same as before. Only an approved host can save, only for their own event, and only from the version they last read. A layout cannot change after anyone has held or booked one of its seats, even if they canceled later. Saving a published event takes it back to draft for review.

Nothing is removed. Seats that exist now become one floor section and keep their ids, labels, prices and bookings. The older function `assign_seating` and the older API request still work.

## Try it on your computer

None of this touches the hosted project.

1. **Look at the screens.** Run `npm run dev` and open `/lab/editor-hall` (the host's editor), `/lab/event-theatre` (400 seats with a balcony), `/lab/event-full` (600 seats) and `/lab/admin-event-hall` (what the reviewer sees). These use made-up data.
2. **Watch the whole journey.** Stop the development server, then run `npm run test:flow`. It makes a 400-seat hall, sends it for review, publishes it, books it and checks a guest in. It uses the real app on an embedded database.
3. **Use it yourself, with invented events.** Stop the development server and run `npm run demo:local`. It prints a link to a hall of 400 seats and the accounts to sign in with. Nothing is kept when it stops.
4. **Use it on a local Supabase.** With Docker and the Supabase CLI, run `supabase start` and `supabase migration up --local`, then point `.env.local` at the local stack. See [setup](setup.md). This path has not been tried on this computer.

The database checks are `npm test` (embedded PostgreSQL) and `npm run test:postgres` (a real local PostgreSQL server, with two buyers at once). Both include an upgrade from data made before this migration.

## Apply it to the hosted project

Do this when nobody is booking. The migration briefly locks the event tables.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it. This migration has no undo script, so the backup is the way back.
2. **Check what is already applied:**

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   These must be there first, in this order: `20261203110620` (checkout), `20261204044758` (refunds and waitlists) and `20261222140000` (Explore filters). When the project was last looked at, on 22 December 2026, all three were missing.

3. **Apply the migration.** Either run `supabase migration up` with the CLI, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261223090000', 'seating_sections') on conflict do nothing;
   ```

4. **Check it.** Open one of your events in the host workspace. Under Seating you should see templates and sections instead of only rows and seats. Then open a published event with numbered seats and choose a seat.

The site needs no restart or new settings.

## Until it is applied

The new code works with the older database. The host sees the earlier editor, for one section of up to 8 rows of 12 seats, and visitors see the same map and hall as before.
