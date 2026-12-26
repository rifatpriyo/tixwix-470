# Giving a ticket to somebody else: a note for the owner

This adds requirement F20. It needs one new database migration, `supabase/migrations/20261224090000_ticket_transfers.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

## Two things to know first

1. **"Confirm email" has to be on before real customers use this.** An offer goes to an email address, and whoever has an account with that address can accept it. While Supabase does not ask people to confirm their address, anybody can register somebody else's address and take their ticket. It is off on the development project now. The switch is in the Supabase dashboard under Authentication → Providers → Email. It needs working email delivery: see [setup](../setup.md).
2. **The worker has to run, or nobody gets a notice.** Offers work without it, but "Someone wants to give you a ticket" and the other notices stay in the queue. Run `npm run worker:post-purchase`, or schedule it as in [Sprint 3 Division 1](../sprint-3-division-1.md#notification-worker).

TixWix sends an email only to somebody who has an account ([notices by email](../email-notices.md)). The person who gives a ticket has to share the link, and the site tells them so.

## What it changes

- Somebody who has a ticket can offer it to an email address. The offer waits 48 hours, and never past the start of the session.
- When the person with that address accepts, they have the ticket. It gets a new code, and the old one stops working.
- The ticket stays in the booking that paid for it. Refunds go only to the buyer, and the new holder never sees the price or the booking.
- If a session moves, a ticket that was passed on goes along without a question. If the organizer cancels, the buyer can ask for the money of every unused ticket, also of the ones they passed on.
- At the door, an old code gets a red screen that says "This ticket was passed on."

Nothing is removed. Existing tickets keep their codes, bookings and dates, and no ticket changes hands because of the migration. The database keeps all of these rules, so an app that uses the same API cannot go around them.

## Try it on your computer

None of this touches the hosted project.

1. **Use it yourself.** Stop any development server and run `npm run demo:local`. It prints the accounts and the link of an offer that waits for an answer. [The result](RESULT.md#four-minute-faculty-demo) has a script of four minutes.
2. **Look at the screens.** Run `npm run dev` and open `/lab/tickets-sent`, `/lab/offer-pending`, `/lab/my-tickets-given` and `/lab/check-in-results`. These use made-up data.
3. **Run the tests.** `npm test` and `npm run test:postgres` check the database rules. `npm run test:flow` follows a ticket through the real app with a buyer, a holder and a host, on an embedded database.

## Apply it to the hosted project

Do this when nobody is booking. The migration briefly locks the ticket and notice tables.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it. This migration has no undo script, so the backup is the way back.
2. **Check what is already applied,** in the SQL Editor:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   These must be there first, in this order: `20261203110620` (checkout), `20261204044758` (refunds and waitlists), `20261222140000` (Explore filters) and `20261223090000` (halls with sections). When the project was last looked at, on 22 December 2026, all four were missing. [Halls with sections](../seating-sections.md) describes them.

3. **Check that accounts can be read.** The new functions compare addresses with those in `auth.users`. No function in this project did that before.

   ```sql
   select has_table_privilege(current_user, 'auth.users', 'select') as can_read;
   ```

   It has to say `true`. If it does not, stop: offers would fail.

4. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261224090000', 'ticket_transfers') on conflict do nothing;
   ```

5. **Check the functions.**

   ```sql
   select p.proname, has_table_privilege(p.proowner, 'auth.users', 'select') as can_read
   from pg_proc p
   where p.pronamespace = 'private'::regnamespace
     and p.proname in ('offer_ticket', 'ticket_transfer', 'respond_to_transfer', 'received_tickets')
   order by p.proname;
   ```

   It has to show four rows, each with `true`.

6. **Turn on "Confirm email"** if it is still off, and start the worker.

The site needs no restart and no new settings. If "Send ticket" does not appear on a ticket within a minute, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Check it with one real offer

You need two accounts of your own with confirmed addresses, and one ticket for a session that has not started.

1. Sign in as the first account and open the ticket under My tickets. Copy its code.
2. Press "Send ticket", type the second address and press "Send offer". Then press "Share link".
3. Open the link in a private window. Before you sign in, the page must not say which ticket it is.
4. Sign in as the second account and press "Accept ticket", then "Show my ticket". The code is a new one.
5. Reload the first account's page. The ticket says "Passed on" and shows no code.
6. As the host, open Ticket check-in and enter the old code. The screen is red and says "This ticket was passed on." If you are ready to use the ticket up, enter the new code: the screen is green.
7. Look at Notifications in both accounts. If they are empty after a few minutes, the worker is not running.

This query counts the offers and shows no address:

```sql
select state, count(*) from private.ticket_transfers group by state;
```

## Until it is applied

The new code works with the older database. "Send ticket" is not there, My tickets and the door are as before, and an offer's link says that there is no offer. The order does not matter: today's site also works on a database that has the migration already.

## Good to know later

- To change how long an offer waits, set `transfer_hours` in `private.post_purchase_settings` (1 to 720). Offers that are already open keep their time.
- An account that has given or been given a ticket cannot simply be deleted in the Supabase dashboard, because the history of the ticket points to it. The same is already true for an account with a booking.
