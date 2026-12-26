# Reviews by people who were there: a note for the owner

This adds requirement F24. It needs one new database migration, `supabase/migrations/20261227090000_attendee_ratings.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

## Three things to know first

1. **Something about customers becomes public.** Until now nobody could read a customer's name on TixWix. From now on, somebody who writes a review shows their **display name, stars, text and the month** to everybody, also to visitors who are signed out. The form says so, with the name, before it is sent. Somebody who writes nothing stays invisible. If the project has a privacy text, add this to it.
2. **Somebody has to read the reports.** A review appears at once. A reported one waits for an administrator under **Reported reviews**, and nobody gets a notice about it. Look there regularly.
3. **An administrator cannot decide about their own event or their own review.** If the only administrator also hosts events, nobody can hide a review of those. Give a second person the role then.

## What it changes

- Somebody who was let in at the door can review the event once it is over, once for each event: 1 to 5 stars, and a text if they like. For a ticket that was passed on, that is the person who came and not the one who paid.
- The event's page shows the reviews and their average, and the average of all events by the same organizer.
- Everybody who is signed in can report somebody else's review. An administrator keeps it, or hides it with a reason that the author reads. A host cannot hide anything.
- The migration adds three tables and nine functions in `private`, and six functions in `public`. It changes no row and no table that exists, and replaces no older function. It writes no review for anybody.

The database keeps all of these rules, so an app that uses the same API cannot go around them.

In the code and the database a review is called a **rating**, because `event_reviews` already means an administrator's decision about a listing.

## Try it on your computer

None of this touches the hosted project.

1. **Use it yourself.** Stop any development server and run `npm run demo:local`. It prints the accounts and the address of an evening with reviews. [The result](RESULT.md#four-minute-faculty-demo) has a script of four minutes.
2. **Look at the screens.** Run `npm run dev` and open `/lab/event-reviews`, `/lab/my-reviews` and `/lab/admin-reviews`. These use made-up data.
3. **Run the tests.** `npm test` and `npm run test:postgres` check the database rules. `npm run test:flow` follows a review from the door to the administrator, with a browser for each person.

## Apply it to the hosted project

The new tables point to `events`, `tickets` and `auth.users`, so changes to those have to wait for a moment while it runs. Do it in a quiet hour.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it.
2. **Check what is already applied,** in the SQL Editor:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   `20261224090000` (giving a ticket to somebody else) has to be there, with everything that it needs: [its note](../ticket-transfer/OWNER-NOTE.md) has the list. The migration for reports, `20261226090000`, comes before this one in time. This one works without it, but the CLI applies both, in that order. Read [the note for reports](../host-reports/OWNER-NOTE.md) first.

3. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261227090000', 'attendee_ratings') on conflict do nothing;
   ```

4. **Check who can call the functions.**

   ```sql
   select p.oid::regprocedure as function,
     has_function_privilege('anon', p.oid, 'execute') as signed_out,
     has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('my_visits', 'save_rating', 'event_ratings', 'report_rating', 'rating_queue', 'decide_rating')
   order by 1;
   ```

   It has to show six rows. `signed_in` is `true` in all of them, and `signed_out` is `true` only for `event_ratings`. The functions check the role themselves.

5. **Check that nobody can read the tables directly.**

   ```sql
   select t as "table", r as role, has_table_privilege(r, t, 'select, insert, update, delete') as allowed
   from unnest(array['private.ratings', 'private.rating_reports', 'private.rating_decisions']) t,
     unnest(array['anon', 'authenticated', 'service_role']) r;
   ```

   It has to show nine rows, each with `false`.

The site needs no restart and no new settings. If My reviews still says "Reviews are not ready on this site yet" after a minute, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Check it with one real visit

You need an event of your own that is over, a customer account whose ticket was checked in there, and an administrator who is not its host.

1. Sign in as the customer and open My tickets. Under "How was it?" the event has a button "Write a review". Write one.
2. Open the event's page in a private window. The review is there with the name and the month, and nothing else about the person.
3. Sign in there as somebody else, press "Report" and choose a reason.
4. As the administrator, open **Reported reviews**, write a reason and press "Hide". Reload the event's page: the review and its stars are gone.
5. As the customer, open My reviews. The reason is there.
6. As the administrator, press "Show again" under Hidden.

This query counts the reviews and shows none of them:

```sql
select count(*) as written, count(hidden_reason) as hidden from private.ratings;
```

## Until it is applied

The new code works with the older database. The event's page shows nothing about reviews, My tickets asks nobody, and the two new pages say that reviews are not ready on this site yet. The order does not matter: today's site also works on a database that has the migration already.

## Good to know later

- People whose tickets were checked in before the migration can review those events too, if the events are over.
- An account that has written, reported or decided cannot simply be deleted in the Supabase dashboard, because the reviews point to it. The same is already true for an account with a booking. To take a name off a review, change the display name of the account.
- A wrong decision can be corrected: "Show again" works at any time, and a new report brings back a review that was changed since it was kept. Every decision is in `private.rating_decisions` with the words that it was about.
- To take the feature back, drop the functions and then the three tables. **That deletes every review.**
