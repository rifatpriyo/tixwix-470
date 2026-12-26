# Complaints about a booking (F19) and loyalty points (F23)

> F19: A four-seat request yields an available adjacent block or no-match explanation; an escalated complaint receives a tracked case and outcome.
>
> F23: A purchase earns points once; redemption cannot exceed the balance; refunds apply the configured reversal.

Both need one new database migration, `supabase/migrations/20261231090000_complaints_and_points.sql`. It was applied to the project's hosted Supabase database on 27 December 2026, after a backup. The steps below are for any other project.

The first half of F19, choosing seats together, existed before and did not change.

## Complaints

- On the page of a paid booking the buyer reports a problem: a topic and a text. A booking has one open complaint at a time, and each has a case number.
- The host answers on `/host/complaints`. The buyer then marks it as solved, replies, or passes it on to TixWix. Without an answer for 3 days they can pass it on as well. A reply starts those 3 days again.
- An administrator closes a case that was passed on, on `/admin/complaints`: accepted or rejected, with a note. Nobody decides about their own event or their own booking. If the only administrator is also the host, give a second person the role.
- A solved or closed case never changes. A trigger refuses it, whoever writes.
- The buyer gets a notice for each answer and for the outcome.
- Only the buyer, the event's host and administrators can read a case. The host sees the buyer's display name, never the email address or the booking's id.
- **An outcome moves no money.** Refunds stay with the refund options of the booking.

## Points

- The rules are the one row of `private.point_rules`: 1 point for every full BDT 100 paid, 1 point is worth BDT 1, points pay for at most half of a booking, and the whole balance expires 12 months after points were last earned or used.
- `private.point_entries` is the ledger. Rows are only added. The balance is their sum, less the points in a payment that is still waiting, so the points of a failed or expired payment are free again without any work.
- Points take the place of a promo code, and a code that of points. They are kept in `discount_minor`, so reports and payouts count what the customer really paid.
- "Earned" and "used" exist once for each booking. A payment result that comes twice adds nothing.
- A refund takes back earned points and returns used ones in proportion to the money. It counts from everything refunded so far and rounds down, so the last part brings back exactly the rest. If those points were used already, the balance goes below zero, and no points can be used until it is above zero again.
- Every change locks the event's row and then the customer, so two checkouts cannot use the same points.
- An expired balance shows as 0 at once. Its row is written with the next purchase or refund. Returned points do not start the 12 months again.
- Purchases from before the migration earn nothing afterwards.

To change a rule, change its row. What was earned or used before stays as it is.

## What was tested

| What                               | How                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules, amounts and access          | `tests/database/complaints-and-points.test.ts`, 10 tests on an embedded PostgreSQL                                                                                          |
| Two checkouts with the same points | `tests/native/points.mjs`, on a native PostgreSQL with parallel connections                                                                                                 |
| From the report to the outcome     | `tests/flow/complaints.spec.ts`, in the real app with a browser each for the buyer, the host and the administrator. Somebody else tries the same requests and gets nothing. |
| From earning points to a refund    | `tests/flow/points.spec.ts`, in the real app                                                                                                                                |
| Accessibility of the new pages     | `tests/flow/accessibility.spec.ts`, in both themes                                                                                                                          |
| A database without the migration   | `npm run test:flow:older` (it leaves out every migration from `20261224090000` on)                                                                                          |
| How the screens look               | `/lab/complaints`, `/lab/admin-complaints`, `/lab/tickets-complaints` and `/lab/points`                                                                                     |

The whole suite ran at the end, on 26 December 2026:

- Lint, type check and build passed. `npm test`: 615 passed. `npm run test:postgres`: 67 checks passed.
- `npm run test:flow`: 47 tests. In the full run with 4 workers 31 passed, 13 failed and 3 did not start, with time-outs and lost connections on a slow computer. Those 16 passed when they were repeated with 2 workers. `npm run test:flow:older`: 1 passed.
- `npm run test:lab`: 984 passed, 11 skipped and 3 ran out of time. Those 3 passed when their file was repeated.
- `npm run test:e2e`: 59 passed, 1 skipped and 2 failed without Supabase settings. Both are one older test that needs an address of a database. With the address of the stand-in, 61 passed and 1 was skipped.

**Not tested:** hosted Supabase, and the new lab screens in the lab's own tests. The flows run on an embedded database behind a stand-in for Supabase.

## Try it

Stop any development server and run `npm run demo:local`. `customer@demo.test` has points and a complaint, `host@demo.test` can answer it, and `admin@demo.test` has one case to decide and one that is closed.

## Apply it to the hosted project

It adds four tables, a column on `bookings` and one on `payment_attempts`, and replaces five functions of the checkout and the refunds. Do it in a quiet hour.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it.
2. **Check what is already applied,** in the SQL Editor. `20261230090000` has to be there:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

3. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261231090000', 'complaints_and_points') on conflict do nothing;
   ```

4. **Check who can call the functions.**

   ```sql
   select p.oid::regprocedure as function,
     has_function_privilege('anon', p.oid, 'execute') as signed_out,
     has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (p.proname like '%complaint%' or p.proname in ('apply_checkout_points', 'point_rules', 'my_points'))
   order by 1;
   ```

   It has to show ten rows, with `signed_out` false and `signed_in` true. The functions check the role themselves.

5. **Check that nobody can read the tables directly.**

   ```sql
   select t as "table", r as role, has_table_privilege(r, t, 'select, insert, update, delete') as allowed
   from unnest(array['private.complaints', 'private.complaint_messages', 'private.point_rules', 'private.point_entries']) t,
     unnest(array['anon', 'authenticated', 'service_role']) r;
   ```

   It has to show twelve rows, each with `false`.

The site needs no new settings. The menu shows the new pages within a minute. If it does not, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Until it is applied

The menu has none of the new pages, and the booking's page and the checkout are as before. The addresses of the new pages say that they are not ready on this site yet, and the requests answer 503.
