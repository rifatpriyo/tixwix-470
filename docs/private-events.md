# Private events and invited guests (F22)

> An uninvited account cannot buy through a shared URL; expired guest allocations follow the release policy.

It needs one new database migration, `supabase/migrations/20261228090000_private_events.sql`. It was applied to the project's hosted Supabase database on 26 December 2026, after a backup. The steps below are for any other project.

## What it does

- In the event editor a host chooses **Public** (as every event was until now) or **Private**. This cannot change once somebody has held or bought a ticket. An administrator approves the event as before.
- A private event has a page **Guests**. The host invites an email address with a ticket limit (1 to 20) and a time to reply by, sees every reply, and can withdraw an invitation while that guest has no active hold and no ticket.
- TixWix sends invited guests no email, so the host sends the link of the event. The invitation belongs to the account whose **confirmed** email address matches.
- The guest accepts or declines on the event's page. Only a guest who accepted can buy, up to the limit. Active holds count, and so do tickets they bought that are not canceled.
- Only the host, administrators and guests with an open or accepted invitation see the event. For everybody else it is not on the home page, in Explore or in search, and its link says "Event unavailable" with a way to sign in. That page is the same as for an event that does not exist.
- **Release policy.** An invitation that is not accepted by its time expires, and its places go back to the host to give to somebody else. The same happens after "no" and after a withdrawal. Nothing runs in the background: every query compares the times.

The rules are in the database, so an app that uses the same API cannot go around them.

## What was decided on the way

- The capacity is the number of places in every session that is not canceled, added up. It is checked when somebody is invited. If the host makes the hall smaller later, no invitation is taken back: the page then says that nothing is left to give away, and a sale still cannot go beyond the seats there are.
- Any hold settles whether an event is private, also one that has run out.
- An address can be invited again when its first invitation is over. The same row is used, so nobody has two.
- A ticket that a guest passes on (F20) still counts for the guest who bought it. Whoever gets it can use it at the door, but the event's page stays closed to them without an invitation.
- A private event has no waitlist, because an offer from it would go around the check of the invitation.

## What was tested

| What                               | How                                                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules, access and the older events | `tests/database/private-events.test.ts`, 19 tests on an embedded PostgreSQL                                                                                                                     |
| Two purchases by one guest at once | `tests/native/private-events.mjs`, on a native PostgreSQL with parallel connections. Also a purchase against a withdrawal, and two invitations for the last places.                             |
| From the draft to the last ticket  | `tests/flow/private-events.spec.ts`, in the real app with a browser for each person. One account has the link and no invitation, and gets nothing from the page, the API, the poster or a sale. |
| Around the site                    | `tests/flow/fourth-person.spec.ts` calls the database's own API                                                                                                                                 |
| A database without the migration   | `npm run test:flow:older`                                                                                                                                                                       |
| Every state of the screens         | `/lab/guests`, `/lab/private-open`, `/lab/unavailable` and more, in `tests/lab/guests.spec.ts` and the accessibility scans                                                                      |

On 26 December 2026 the whole suite ran on this branch: lint, typecheck and the build are clean, `npm test` has 561 passes, `test:postgres` 63 checks, `test:flow` 43 and `test:flow:older` 1, and `test:preview` passes. `test:lab` had 959 passes, 11 skips for one kind of device only, and 2 failures in the new test for the guest list, which pressed a button before it was ready; corrected, it passed three times in a row on both sizes. `test:e2e` has 61 passes and 1 skip when the build reads from the stand-in. Without any Supabase address 2 of its tests fail, as they do on `main`: the calendar link then answers 500 and not 503.

**Not tested:** hosted Supabase. The policy for posters was tested with a stand-in for Supabase Storage, and the confirmed address with one for Supabase Auth.

## Try it

Stop any development server and run `npm run demo:local`. It prints the accounts and the address of a private event: `customer@demo.test` has accepted, `guest@demo.test` can still answer, `regular@demo.test` declined, and `visitor@demo.test` was never invited.

## Apply it to the hosted project

**"Confirm email" has to be on** in the Auth settings. While it is off, somebody can register with the address of a guest and read the event.

The migration adds a column to `events` and replaces the functions that sell tickets, so changes to those wait for a moment. Do it in a quiet hour.

1. **Make a backup** in the Supabase dashboard, or with `supabase db dump`. Check that you can open it.
2. **Check what is already applied,** in the SQL Editor:

   ```sql
   select version from supabase_migrations.schema_migrations order by version;
   ```

   Every earlier migration has to be there, up to `20261227090000` ([reviews](attendee-reviews/OWNER-NOTE.md)). This one replaces functions that they made.

3. **Apply the migration.** Either run `supabase migration up --linked` with the CLI, after `supabase link` to the right project, or paste the whole file into the SQL Editor and press Run once. It is one transaction, so if anything fails, nothing changes. If you use the SQL Editor, record it afterwards so that the CLI does not run it again:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('20261228090000', 'private_events') on conflict do nothing;
   ```

   `migration up` applies every file that is not recorded yet, so also the one for [payouts](host-payouts.md).

4. **Check who can call the functions.**

   ```sql
   select p.oid::regprocedure as function,
     has_function_privilege('anon', p.oid, 'execute') as signed_out,
     has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('event_guests', 'invite_guest', 'withdraw_invitation', 'my_invitation', 'respond_to_invitation')
   order by 1;
   ```

   It has to show five rows, with `signed_out` false and `signed_in` true.

5. **Check that nobody can read the table,** and that every event is still public:

   ```sql
   select r as role, has_table_privilege(r, 'private.event_invitations', 'select, insert, update, delete') as allowed
   from unnest(array['anon', 'authenticated', 'service_role']) r;
   select visibility, count(*) from public.events group by visibility;
   ```

   The first has to show `false` three times, and the second only `public`.

6. **Try it with a real event.** Make a private one with a poster, approve it and invite an address of your own. Open its link signed out, as another account and as the guest. Only the guest may see the event and the poster.

The site needs no new settings. If the editor does not ask "Who can see it" after a minute, run `notify pgrst, 'reload schema';` in the SQL Editor.

## Until it is applied

The editor does not ask, the page Guests is not there, and every event is public as before. The order of the site and the migration does not matter.
