# Reports for hosts: a note for the owner

This adds requirement F18. It needs one new database migration, `supabase/migrations/20261226090000_host_reports.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

## What it changes

- A host has a new page, **Reports**: tickets sold, net sales, refunds and visitors for any period of up to 366 days, for all events or for one, and how full each session is right now. The same numbers can be downloaded as a CSV file.
- The migration adds five functions in `private` and two in `public`. It adds no table and no column, changes no row, and replaces no older function. It only reads.
- Only the approved host of an event gets its report. An administrator who is not that host does not. No answer and no file names a customer, a booking or a ticket code.

## Try it on your computer

None of this touches the hosted project.

1. **Use it yourself.** Stop any development server and run `npm run demo:local`. It prints the accounts and the address of a report with a month of sales. [The result](RESULT.md#three-minute-faculty-demo) has a script of three minutes.
2. **Look at the screens.** Run `npm run dev` and open `/lab/reports`, `/lab/report-canceled`, `/lab/report-below` and `/lab/report-year`. These use made-up data.
3. **Run the tests.** `npm test` and `npm run test:postgres` check the numbers. `npm run test:flow` sells, refunds and lets people in, and compares the page with the file.

## Apply it to the hosted project

It takes no lock that a booking would wait for, so any time will do. Applying it during a quiet hour is still a good habit.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it.
2. **Check what is already applied,** in the SQL Editor:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   These must be there first, in this order: `20261203110620` (checkout), `20261204044758` (refunds and waitlists), `20261222140000` (Explore filters), `20261223090000` (halls with sections) and `20261224090000` (giving a ticket to somebody else). [The note for ticket transfer](../ticket-transfer/OWNER-NOTE.md) describes the last one.

3. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261226090000', 'host_reports') on conflict do nothing;
   ```

   **Careful with the CLI:** `migration up` applies every file that is not recorded yet. If the migration for reviews is in the folder too, it comes right after this one. That is fine, but read [its note](../attendee-reviews/OWNER-NOTE.md) first.

4. **Check who can call the functions.**

   ```sql
   select p.oid::regprocedure as function,
     has_function_privilege('anon', p.oid, 'execute') as signed_out,
     has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p
   where p.proname in ('host_report', 'host_report_rows', 'report_movements', 'report_scope', 'session_fill')
   order by 1;
   ```

   It has to show seven rows. `signed_out` is `false` in all of them, and `signed_in` is `true` only for the four called `host_report` and `host_report_rows`.

The site needs no restart and no new settings. If the page still says "Reports are not ready on this site yet" after a minute, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Check it with one real event

1. Sign in as a host who has sold tickets and open **Reports**.
2. Choose the event and a period that you know. Compare "Tickets sold" with the bookings you know of.
3. Press "Download CSV", open the file in a spreadsheet and add up the column "Amount (BDT)". It has to be exactly "Net sales".
4. Sign in as another host and open the address of the first host's report. It has to say "This is not here".

## Until it is applied

The new code works with the older database. The page is in the menu and says that reports are not ready on this site yet; both requests answer 503. Everything else is as before. The order does not matter: today's site also works on a database that has the migration already.

To take it back, drop the seven functions. Nothing depends on them, and no data is lost.
