# Reports for hosts (F18): result

Four phases were planned in [PLAN.md](PLAN.md). All four are done. This file records what was built, how it was checked, and what nobody has checked yet. The work was done on 25 and 26 December 2026, on the branch `host-reports-and-reviews`, before the [reviews by attendees](../attendee-reviews/RESULT.md).

**The most important limit:** none of this has run against a real Supabase project. It ran on the same migrations in local databases. [The owner's note](OWNER-NOTE.md) says how to apply the migration and check it.

## What was built

| Who    | What they can do now                                                                                                                                                                                                                                                         |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host   | Open **Reports**, choose all events or one, one session, and a period of up to 366 days. Read tickets sold, net sales, refunds and visitors, a chart by day, week or month, a table by event or ticket type, and how many seats of each session are sold, held and left now. |
| Host   | Download the same rows as a CSV file that a spreadsheet opens. Adding up its column "Amount (BDT)" gives the net sales on the page.                                                                                                                                          |
| An app | Do both over two requests: see [the API](../api.md#reports-for-hosts).                                                                                                                                                                                                       |

The page works without JavaScript. The numbers come from the database, in `supabase/migrations/20261226090000_host_reports.sql`, which only reads. Everything is a sum over the rows of one function, `private.report_movements`. Host earnings (F25) can build on it.

## Evidence for each rule

"Embedded" is PostgreSQL inside the test (`tests/database/host-reports.test.ts`). "Native" is a real local PostgreSQL server with several connections (`tests/native/reports.mjs`). "App" is the real site in a browser on the embedded database (`tests/flow/reports.spec.ts`).

| Rule                       | Embedded                                                                                                                     | Native                                                      | App                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| R1 The same rows           | every test compares the totals with the sums of the days, the parts, the sessions and the rows of the file                   | "every answer adds up while people buy, refund and come in" | "its file adds up to the page"                                                                |
| R2 The day it happened     | "counts a refund only when the money went back", "uses Dhaka days"                                                           |                                                             | "a report and its file agree about what was sold, paid back and used"                         |
| R3 Dhaka days, at most 366 | "uses Dhaka days, whatever time zone the database is in", "refuses a period that is no period"                               |                                                             | "a host changes the period by touch"                                                          |
| R4 What was really paid    | "shares a discount as a refund does, to the last paisa", "agrees with the refund offer for ticket types of different prices" |                                                             |                                                                                               |
| R5 Refunded is no attendee | "does not count a refunded ticket as an attendee"                                                                            |                                                             | "a report and its file agree"                                                                 |
| R6 Now is not the period   | "counts a hall right now, and changes nothing by looking"                                                                    |                                                             |                                                                                               |
| R7 Only its host           | "answers only the approved host of the event", "names no customer, booking or ticket code", "opens nothing else"             |                                                             | "tells nobody else anything", also in `fourth-person.spec.ts`                                 |
| R8 Reading changes nothing | "changes nothing by looking"                                                                                                 | "reading waits for no lock and takes none"                  |                                                                                               |
| R9 Any order of release    | every older database test passes with the migration                                                                          |                                                             | New site, older database: `npm run test:flow:older`. Site of `main`, new database: see below. |

**The second half of the last rule.** The code of `main` at `681bfac` was unpacked into a folder of its own and got the two new migrations, and nothing else. Its own 25 flow tests passed.

Periods of 1, 31, 32, 183, 184 and 366 days, the turn of a year and 29 February are in `tests/unit/reports.test.ts` and in the embedded tests.

## What was changed in the draft of the migration

The draft came with the plan. The tests were written first, from the rules, and then the draft was reviewed line by line. It is deleted now. Changed were the comment at its top, and one check: a year outside 2000 to 2999 is refused. The draft refused only infinite dates, and the very last date that PostgreSQL knows has no day after it, which ended in an error.

## Checks

All of these ran on 26 December 2026 on this branch, with both features together, one after another, on Windows with Node 22.24.0, after the last change to the code.

| Command                             | What it ran on                                                                               | Result                                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run lint`, `npm run typecheck` | The code                                                                                     | pass                                                                                            |
| `npm test`                          | Unit tests with mocked answers, and the database rules on embedded PostgreSQL                | 525 pass                                                                                        |
| `npm run test:postgres`             | A native PostgreSQL server; Auth and Storage are scaffolding                                 | 58 pass                                                                                         |
| `npm run test:flow`                 | The real app in development mode, on the stand-in                                            | 34 pass                                                                                         |
| `npm run test:flow:older`           | The same on a database without `20261224090000_ticket_transfers.sql` and everything after it | 1 pass                                                                                          |
| `npm run test:lab`                  | Lab screens with invented data; no server work, no database                                  | 866 pass, 11 skipped, 9 failed in the full run; those 9 then passed 36 of 36 repeats: see below |
| `npm run test:e2e`                  | The production build, signed out, without Supabase settings                                  | 59 pass, 1 skipped, **2 fail**: see below                                                       |
| `npm run test:e2e`                  | The same, reading from the stand-in and not from Supabase                                    | 61 pass, 1 skipped                                                                              |
| `npm run test:preview`              | The 3D view alone                                                                            | 5 pass                                                                                          |
| `npm run build`                     | The production build                                                                         | pass                                                                                            |
| `npm run test:integration`          | Real Supabase                                                                                | **not run**                                                                                     |

The full lab run took 37 minutes, and nine older tests failed in it. Eight ran out of their 30 seconds, and one counted a drawing of the 3D hall too many. Repeated on a fresh server, two times on each screen size, all of them passed, most in a few seconds. The likely cause is a computer that had slowed down. A full lab run of F18 alone had passed before (739 pass, 11 skipped).

The two that fail are one test, on two screen sizes: the calendar link of an unknown event answers 500 and not 503 when no Supabase address is set. That is older than this work, fails on `main` in the same way and was left alone.

**How fast it is.** On native PostgreSQL, with 40,000 sold and 40,000 used tickets in one event, the report took 1.1 to 1.3 seconds and a page of 5,000 rows 0.7 to 2.7 seconds, on a computer that was busy with other tests.

The demo below was also walked through on `npm run demo:local` by a script, at 390 and 1440 px and in both themes. Each time the net sales on the page were exactly the sum of the file. Nothing scrolled sideways and no page reported an error. The new states are in the design lab, and pictures of them in both themes were looked at.

## Not tested

- **The hosted Supabase project,** with its own number of rows and its time limit for a request.
- **Excel, Google Sheets and LibreOffice.** The file was read by the tests, and not opened in one of these programs. It has the byte order mark and the line ends that Excel expects.
- **Real phones, Safari, Firefox and screen readers.** Everything ran in Chromium.

## Known limits

- A file has at most 100,000 rows. Above that the site asks for a shorter period.
- The money is from demo payments (F9). No fee and no payout is in it: that is F25.
- An administrator who is not the host of an event cannot read its report. The plan wants it that way.
- "Reports" is in the menu before the migration is applied too. The page then says that reports are not ready.
- A report is read from the start each time and is not kept. Two people who open it at different moments can see different numbers, and the page says from when they are.

## Three-minute faculty demo

It needs only `npm run demo:local`: no Supabase, no keys, no internet. A script rehearsed it on 26 December 2026.

**Before the class**

1. Check that `node -v` says 22.18 or newer in version 22, or 24. Stop any development server.
2. Run `npm run demo:local` and wait for "TixWix is ready". Leave the terminal open: it shows the password and the address of the report.
3. Sign in as `host@demo.test`, and have a spreadsheet program ready.

**0:00 How the month was (60 s)**

1. Open **Reports**. It shows all events of Tin Roof Collective in the last 30 days.
2. Press **Two Storeys High** in the table "By event". It says 19 tickets sold, net sales of BDT 18,000, BDT 1,080 refunded and 4 people who came in.
3. Say that every number counts on the day it happened: the refund is from today, for a sale of 26 days ago.
4. Above the chart, choose "Tickets" instead of "Net sales".

**1:00 How full it is now (45 s)**

1. Go down to the sessions. For each night it says how many seats are sold, held and left **right now**, whatever the period is.
2. Choose "Last 7 days" at the top. The numbers above change, and the sessions do not. Choose the last 30 days again.

**1:45 Check it in a spreadsheet (60 s)**

1. Press "Download CSV" and open the file. Every row is one ticket that was sold, refunded or used, with its time. There is no name, address or ticket code in it.
2. Add up the column "Amount (BDT)", for example with `=SUM(…)`. It is exactly the number under "Net sales". Refunds are in there with a minus.

**2:45 What is not finished (15 s)**

Payments are a demo. The migration has been on the hosted project since 26 December 2026.

Press Ctrl+C in the terminal at the end. To repeat the demo, start it again: everything is new.

## For the SRS

**F18, sales and attendance reports.** An approved host can read, for all of their events or for one event and session, and for any period of up to 366 Dhaka calendar days: the number of tickets sold, the money received after discounts, the refunds, the net sales and the number of people who were let in. A sale, a refund and a visit each count on the day they happened. The report shows them by day, week or month and by event or ticket type, and beside them, for this moment, how many places of each session are sold, held and left. The host can download the rows as a CSV file. Refunds that are still open are shown on their own and are in no total.

**Acceptance criterion.** Given a host whose event has sales, refunds and visitors, when they choose a period, then the totals equal the sums of the days, of the ticket types and of the rows of the file for the same period, and a refunded ticket is not counted as an attendee. Another host, a customer or an administrator cannot read it. This is checked by `tests/database/host-reports.test.ts` and `tests/flow/reports.spec.ts`.

**Status.** Complete in the code. It works only where the project owner has applied `20261226090000_host_reports.sql`.
