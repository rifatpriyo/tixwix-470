# Earnings and payouts for hosts (F25)

> Refunds reduce the payable balance and one earning cannot enter two completed settlements.

It needs one new database migration, `supabase/migrations/20261229090000_host_payouts.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

**No real money moves,** and both pages say so. Since 29 December 2026 a payout has an account, a page and a statement, and the site makes the payment reference itself: see [payments and payouts](payments-and-payouts.md).

## What it does

- **Earnings** (`/host/earnings`) shows a host the sales, the refunds, the platform's fee, what can be paid now, what is still waiting, and past payouts.
- Sales and refunds come only from `private.report_movements`, which the reports use too, so both always agree.
- The fee is **5% of sales minus refunds**. The function `private.platform_fee_percent()` is the one place that says so, and each payout keeps the percentage it was made with.
- Money can be paid once its session is over, if the session was not canceled and the ticket has no refund in progress.
- "Request payout" takes everything that can be paid, if that is above zero. A refund that comes after a payout lowers the next balance, which can go below zero.
- **Settlements** (`/admin/settlements`) lists the requests. An administrator approves and pays one, or rejects it with a note that the host reads. Rejecting frees the money for a new request. Nobody decides on their own payout, and a decided payout never changes.

## How the money stays in one place

- A payout keeps one row for each sale and each refund in it. The ticket and the kind are the primary key, so the same one cannot be in two payouts, whoever writes it.
- A request locks the row of the host. A second one waits, and then sees what the first one took.
- A trigger refuses every change to a payout that is decided, and to its rows. A rejected payout keeps its amounts and its note, and gives up its rows.

## What was decided on the way

- Money of a canceled session has a line of its own on the page. It goes back to the buyers, so it is neither payable nor waiting.
- The fee is counted for each part and for each payout, and rounded to the paisa there. The parts always add up to the totals.
- If the only administrator is also a host, nobody can decide on that host's payouts. Give a second person the role then.

## What was tested

| What                             | How                                                                                                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules, amounts and access        | `tests/database/payouts.test.ts`, 15 tests on an embedded PostgreSQL                                                                                                          |
| Two requests at once             | `tests/native/payouts.mjs`, on a native PostgreSQL with parallel connections. Also two decisions at once.                                                                     |
| From the sale to the decision    | `tests/flow/payouts.spec.ts`, in the real app: a sale, a refund, a rejected request and an approved one. Another host, a customer and a visitor try the same and get nothing. |
| Around the site                  | `tests/flow/fourth-person.spec.ts` calls the database's own API                                                                                                               |
| A database without the migration | `npm run test:flow:older`                                                                                                                                                     |
| Every state of the screens       | `/lab/earnings`, `/lab/earnings-below`, `/lab/settlements` and more, in `tests/lab/payouts.spec.ts` and the accessibility scans                                               |

The results of the whole suite are in [the document about private events](private-events.md#what-was-tested), which came with this one.

**Not tested:** hosted Supabase, and a host with a very large number of sales. The page adds up all of a host's sales each time.

## Try it

Stop any development server and run `npm run demo:local`. `host@demo.test` has a rejected payout and one that waits, and `admin@demo.test` can decide about it under Settlements.

## Apply it to the hosted project

It adds two tables and changes nothing that exists. The new tables point to `tickets` and `auth.users`, so changes to those wait for a moment. Do it in a quiet hour.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it.
2. **Check what is already applied,** in the SQL Editor:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   `20261226090000` ([reports](host-reports/OWNER-NOTE.md)) has to be there, with everything that it needs. This migration does not need the one for [private events](private-events.md), but the CLI applies both, in that order.

3. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261229090000', 'host_payouts') on conflict do nothing;
   ```

4. **Check who can call the functions.**

   ```sql
   select p.oid::regprocedure as function,
     has_function_privilege('anon', p.oid, 'execute') as signed_out,
     has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('platform_fee_percent', 'host_earnings', 'request_payout', 'settlement_queue', 'decide_payout')
   order by 1;
   ```

   It has to show five rows, with `signed_out` false and `signed_in` true. The functions check the role themselves.

5. **Check that nobody can read the tables directly.**

   ```sql
   select t as "table", r as role, has_table_privilege(r, t, 'select, insert, update, delete') as allowed
   from unnest(array['private.payouts', 'private.payout_rows']) t,
     unnest(array['anon', 'authenticated', 'service_role']) r;
   ```

   It has to show six rows, each with `false`.

6. **Compare one host.** Sign in as a host who has sold tickets. Sales and refunds under Earnings have to be the same as in a report about the whole time.

The site needs no new settings. The menu shows both pages within a minute. If it does not, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Until it is applied

The menu has neither page. Their addresses say that payouts are not ready on this site yet, and the requests answer 503. Everything else is as before.
