# TixWix: sales and attendance reports for hosts (SRS F18)

> **SRS F18:** "The system shall report sales, holds, remaining capacity, refunds, revenue, and check-ins for the host's events with filters and exports."
> **Acceptance:** "Report totals reconcile with the selected period; refunded tickets are not counted as attendees."

It comes next because everything it reports is already in the database, it needs no outside service or key, and it only reads. Host earnings (F25) will need the same numbers later.

## How this is run

This plan and the one for reviews (F24, `docs/attendee-reviews/PLAN.md`) are done in one run, on one branch, and end in one pull request. This one comes first.

The phases below are the order of the work, not places to stop. Finish a phase, check its "Done when" list, commit, and go straight on to the next one. Where a phase says "the report", put the evidence for the rules into this feature's `RESULT.md` and everything else into your final report.

Applying the migration to the hosted project is the owner's step. The last phase writes the note for it.

---

# Shared brief

Keep this in mind for every phase. Read it again when your context was shortened.

## Goal

A host opens one page and knows how an event is doing, and every number on it can be checked.

The story to keep in mind: Tin Roof Collective sold a play for two nights. On Monday they choose the event and "Last 30 days". They see how many tickets were sold, what was paid, what went back as refunds and how many people came. Below that they see, for each night, how many seats are sold, held and left at this moment. They download the file, add up one column in a spreadsheet and get exactly the number on the page.

## The rules

The database enforces R1 to R8. Pages and the API only explain them.

- **R1. Every number of a period comes from the same rows.** There are three kinds of row: a ticket was sold, a refund for a ticket succeeded, or a ticket was used at the door. The totals, the days, the events or ticket types, the sessions and the export are all sums over these rows, so they always agree.
- **R2. Each row counts on the day it happened.** A sale counts when the booking was confirmed, a refund when the money went back, and a visit when the ticket was checked in. A refund in July for a sale in June lowers July. The net for a period can therefore be negative, and that is right.
- **R3. Days are Dhaka calendar days,** and both ends of a period are included. A period has at most 366 days.
- **R4. Money is what was really paid.** One ticket's share of a promo discount is worked out exactly as refunds do it (`private.refund_options`), to the last paisa. Ticket price minus discount is paid. Paid minus refunded is net.
- **R5. A refunded ticket is never an attendee.** A refund that is still open is in no total. It is shown on its own, as money that may still go back.
- **R6. "Now" is not the period.** Capacity, sold, held and left are counted for this moment, and the page says so. Held is unpaid bookings whose time has not run out, waitlist offers included. For each session, sold plus held plus left is the capacity, and blocked seats are in none of them.
- **R7. Only the approved host of the event** can read its report. Everybody else, also an administrator, gets the same answer as for an event that does not exist, or "access required". No answer and no file contains a customer's name, address, id, booking or ticket code.
- **R8. Reading changes nothing.** No lock, no expiry, no write.
- **R9. Any order of release is safe.** The new site works on a database without the migration and says there that reports are not ready. Today's site works on a database with it.

If a rule turns out to be impossible or unsafe, do not change it quietly. Leave that part out, finish the rest, and say so at the top of your final report and in the pull request.

**Not in this feature:** fees, earnings and payouts (F25), a report for administrators, forecasts, sending reports by email, visitor statistics, and PDF export.

## The contract

Later phases rely on these names. If you have to change one, change it here too.

**Database functions,** callable only by a signed-in person and answered only for an approved host:

| Function                                                                                       | Answers with                                                                 |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `host_report(p_event uuid, p_session uuid, p_from date, p_to date)`                            | The report. No event means all of the host's events.                         |
| `host_report_rows(p_event uuid, p_session uuid, p_from date, p_to date, p_page integer)`       | The rows behind it, oldest first. 5001 rows a page, so that 5001 means "more". |

Both refuse with `42501` (not an approved host), `P0002` (not your event, or a session of another event) and `22023` (no period, more than 366 days, or a session without its event).

**JSON:**

```ts
type Figures = {
  sold: number;
  gross_minor: number; // ticket prices
  discount_minor: number;
  paid_minor: number; // gross - discount
  refunded: number; // tickets
  refunded_minor: number; // positive
  net_minor: number; // paid - refunded, can be negative
  attended: number;
};
type HostReport = {
  event_id: string | null;
  session_id: string | null;
  from: string; // "2026-12-01"
  to: string;
  generated_at: string;
  totals: Figures;
  days: (Figures & { day: string })[]; // only days on which something happened
  events: (Figures & { id: string; title: string })[] | null; // when no event is chosen
  categories: (Figures & { id: string; name: string })[] | null; // when one is
  sessions:
    | (Partial<Figures> & {
        id: string;
        starts_at: string;
        canceled_at: string | null;
        now: {
          capacity: number;
          sold: number;
          held: number;
          remaining: number;
          refund_pending: number; // part of sold
          attended: number;
        };
      })[]
    | null;
  open_refunds: { tickets: number; amount_minor: number };
  // What the filters offer. Sessions are there only for the chosen event.
  choices: {
    id: string;
    title: string;
    sessions: { id: string; starts_at: string; canceled_at: string | null }[] | null;
  }[];
};
type ReportRow = {
  at: string;
  kind: "sale" | "refund" | "check_in";
  event_title: string;
  starts_at: string | null;
  category_name: string;
  label: string;
  admission_number: number;
  price_minor: number | null; // sales only
  discount_minor: number | null;
  amount_minor: number; // a sale is positive, a refund negative, a visit 0
};
```

**API**, through the same controllers, checks and private caching as the rest:

| Request                                                  | Answer                                                                                              |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET /api/host/reports?event=&session=&from=&to=`        | `{ report }`. Without dates: the last 30 days, today included.                                      |
| `GET /api/host/reports/export` with the same four        | A CSV file. 422 "Choose a shorter period to export." above 100,000 rows.                            |

**Page:** `/host/reports`, with the same four names in its address, so that a report can be bookmarked.

**Words on screen.** Use the same few everywhere: "Tickets sold", "Ticket prices", "Discounts", "Paid", "Refunded", "Net sales", "Came in", "Right now", "Held", "Left". Call it "Net sales" and never "earnings" or "profit", because TixWix has no fees or payouts yet.

## What has been tried already

On 25 December 2026 the database part was tried in a scratch copy of `main` at `681bfac`. `trial-migration.sql` is that draft. On embedded PostgreSQL it passed new checks for a promo discount that does not divide evenly, refunds that are open and finished, both sides of midnight in Dhaka, a net below zero, sums of every part against the totals, sums of the export rows, and strangers. All 59 embedded and 52 native database tests that existed passed with it, and the site's 25 flow tests passed too. One of them, an accessibility check, first failed in the full run on a busy computer and passed when it was repeated. (Both drafts, F18 and F24, were applied together for this.) With 40,000 sold tickets in one event the report took less than a second. A hall with two sections, blocked seats, an open hold and an expired one added up as well. Waitlist offers, moved sessions and tickets that were passed on were not tried with it. Nothing from Phase 2 on has been built, and nothing has run on a hosted Supabase project.

## Facts that matter in every phase

- The hosted project is shared, and may not have the newest migrations. Everything new must cope with a database that does not have this one, as F20 does.
- `/host` is the list of a host's events and `src/services/host-home.ts` its service. `private.event_operations` counts unused tickets. Neither is a report, so leave both alone.
- Payments are a demo (F9). Money that arrived too late or twice is in the administrator's reconciliation list and not in a confirmed booking, so it is not in this report. The page says in one line that it covers confirmed bookings.
- The browser tests find controls by accessible name. Read `tests/lab`, `tests/e2e`, `tests/e2e-live` and `tests/flow` before you rename one.
- An Android app will use the same API later. No rule may live only in a page.

## Working rules

- Read `AGENTS.md` and `CLAUDE.md` first and follow them. Where this plan and the code disagree about a name, the code is right. Where they disagree about behaviour, the rules above are right.
- Never touch the shared Supabase project: no migrations, seeds, resets or writes. Never print or commit `.env.local`.
- Commit in small steps on the current branch. Push only at the very end, after both features are finished. Never merge or deploy.
- Add no package, also not for the chart or the CSV file. Everything this needs is installed.
- Say plainly in your report what ran on mocked answers, on the embedded database, on native PostgreSQL, or not at all. A skipped test is not a pass.

## Checks

Before this feature, `docs/ticket-transfer/RESULT.md` recorded: `npm test` 436 pass, `npm run test:postgres` 52, `npm run test:flow` 25, `npm run test:flow:older` 1, `npm run test:lab` 682 and 10 skipped, `npm run test:e2e` 61 and 1 skipped, `npm run test:preview` 5. On a computer without Supabase settings, one `test:e2e` test about the calendar link answers 500 and not 503. That fault is older than this work: leave it alone and list it.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` in every phase, and the other suites that the phase names. Run the slow suites at the end of a phase, not after every change. While you fix something, run only the tests that failed, and run the whole suite once at the end. Do not weaken or skip a test to make it pass. An older test may change only where this feature changes what it describes, and your report lists each one.

---

# Phase 1: The numbers, worked out by the database

**Goal:** R1 to R8 hold in PostgreSQL. No page or API changes yet.

Read before you design: `supabase/migrations/20261203110620_checkout_admission.sql` (payments and tickets), `20261204044758_post_purchase.sql` (`refund_options`, `item_allocation`, refunds and their history) and `20261223090000_seating_sections.sql` (`taken_seats`, blocked seats). Always build on the newest version of a function.

**Build**

1. **The tests come first.** Write `tests/database/host-reports.test.ts` from the rules, before you open the draft, so that it checks the draft instead of repeating it. Work out the expected numbers by hand in the test, never with the same formula. At least:
   - a promo discount that does not divide evenly over three tickets, with one of them refunded, compared to the paisa with what `booking_care` offers as refund;
   - an open refund, a failed one and one that succeeded;
   - a sale one second before and one at midnight in Dhaka, a refund in a later period than its sale, and a period without anything;
   - the acceptance: a used ticket whose status is then forced to canceled is no longer an attendee;
   - for every report in the file, one helper that adds up days, events, ticket types, sessions and export rows and compares each figure with the totals;
   - sold, held, left and capacity for a hall with two sections, blocked seats, an accessible seat and standing tickets, with an expired hold and a waitlist offer that waits;
   - a ticket that was passed on and used by its holder, a moved session and a canceled one;
   - a stranger, a customer, an administrator, another host, `anon`, `service_role`, and a session of another event;
   - no name, address, person, booking or ticket code in any answer.
2. **The migration,** `supabase/migrations/20261226090000_host_reports.sql`. If a newer file exists by then, use a later timestamp. Start from `docs/host-reports/trial-migration.sql`. Review that draft line by line as if a stranger had written it, because you own the result. If the file is missing, write the migration from the rules and the contract.
3. **Delete the draft** when the migration is done.

**Facts that will catch you out**

- The report function has to stay `stable`. A `volatile` one sees a new state of the database in each query inside it, and then the totals and the days can disagree while somebody is buying.
- A discount belongs to the whole payment. Dividing it by the number of tickets loses paisas. The shares are differences of running sums, in the order of item id and admission number.
- Running sums need every ticket of the booking. Filter by booking, never by ticket, before the window function.
- `private.refunds.updated_at` changes for other reasons. The day of a refund is its `succeeded` row in `private.refund_history`.
- Filtering a `timestamptz` by date in the database's own time zone is wrong for six hours of every day.
- A numbered ticket type has a `capacity` that may be older than its hall. Count seats that are not blocked. A database that never had sections has the column `blocked` too, because the earlier migration adds it.
- `search_path` is empty in these functions, so every table and function needs its schema.
- A new function can be called by everybody until you revoke it, also the `private` helpers.

**Done when**

- The new tests pass in `npm test`, and every database test that existed passes with no expectation changed.
- `npm run test:postgres` passes with the migration applied.
- `npm run test:flow` passes: today's site works unchanged on the new database (one half of R9).
- The report lists R1 to R8 with the test that proves each one, everything you changed in the draft and why, and how long the report takes for an event with 40,000 tickets.

---

# Phase 2: The API and the export file

**Goal:** an app or a spreadsheet can get the whole report, on a database with or without the migration. No new screen yet.

**Build**

- **Types and pure rules** in `src/lib/reports.ts`, without zod: the types above, the ready-made periods (7, 30, 90 and 365 days, "This month"), today in Dhaka, and grouping days for a chart. Up to 31 days show single days, up to 183 days show weeks from Monday, and more show months. Empty days and groups are filled in with zeros, and the first and last group may be shorter. The zod schema goes into `src/lib/report-schemas.ts`.
- **The layers.** `src/repositories/reports.ts`, `src/services/reports.ts`, `src/controllers/reports.ts` and two route files, `src/app/api/host/reports/route.ts` and `src/app/api/host/reports/export/route.ts`. Follow how `src/controllers/transfers.ts` does it, down to the repository. Add both functions to `src/lib/domain.ts`.
- **Without the migration** a missing function answers `PGRST202`. Both requests then answer 503 with "Reports are not ready on this site yet." and the code `REPORTS_UNAVAILABLE`.
- **The file.** One line for each row, oldest first, with these columns: When (Asia/Dhaka), What (Sale, Refund, Check-in), Event, Session (Asia/Dhaka), Ticket type, Seat or ticket, Ticket price (BDT), Discount (BDT), Amount (BDT). The amount of a refund is negative, so the column adds up to "Net sales". There is no line with a total, because it would be counted again. Name the file after the dates, for example `tixwix-2026-12-01-to-2026-12-25.csv`.
- **Tests:** unit tests for the periods, the grouping, the CSV text, the controllers and the missing migration; and `tests/flow/reports.spec.ts`, where a buyer buys with a promo code, gets one refund and is checked in over the API, and the file adds up to the report. Add the two requests to `tests/flow/older-database.spec.ts`.
- **`docs/api.md`:** a section with both requests, their answers and errors.

**Facts that will catch you out**

- `checkoutResult` turns every code it does not know into 503, also `PGRST202`. Handle that one first, as `src/repositories/transfers.ts` does.
- A spreadsheet runs a text that starts with `=`, `+`, `-` or `@`, also after a tab or a line break. Put an apostrophe before such a text. Do this for the text columns only, or a refund of -500.00 stops being a number.
- Excel reads Bangla correctly only when the file starts with a byte order mark. Quote every text, double the quotes inside it, and end lines with CRLF.
- Write money from whole paisas with integer arithmetic and always two decimals, without "BDT" and without separators.
- Leave the 5001st row of a page out of the file. It is the first row of the next page.
- `URLSearchParams` gives an empty text for `event=`, which is what a form sends for "All events". That is no event, not a wrong id.
- The answer must not be cached anywhere: use the same headers as `ticketDownload`.

**Done when**

- The flow test passes. It reads the file with a small CSV reader of its own and compares sold, refunded, net and check-ins with the report.
- A title like `=1+1`, one with quotes and a line break, and a Bangla title come out safe and readable in the file, in a test.
- `npm run test:flow:older` passes with 503 for both requests, and all other pages open as before (the other half of R9).

---

# Phase 3: The report page

**Goal:** a host answers "how is my event doing?" in ten seconds, on a phone too.

**Build**

- **Where it is.** "Reports" in the hosting group of `src/lib/navigation.ts`, after "Host dashboard", and "Report" beside the other pages of an event in `src/components/event-frame.tsx`, which leads to `/host/reports?event=<id>`. An administrator who is no host sees neither.
- **The page,** `src/app/host/reports/page.tsx` with `src/components/screens/report-view.tsx`, made on the server. In this order:
  1. **Filters:** event, session (only after an event is chosen), and the period, as links for the ready-made ones and two date fields for any other. It is a form with GET and works without JavaScript. The heading of the numbers says in words what they are about, for example "Two Storeys High, 1 to 25 December".
  2. **The figures:** Tickets sold, Net sales, Refunded and Came in. Under Net sales one line shows how it comes about: ticket prices, less discounts, less refunds. When refunds are open, one line says how many tickets and how much money may still go back.
  3. **The chart:** net sales for each day, week or month of the period, with a switch to tickets sold.
  4. **Right now,** only when an event is chosen: for each session a bar with sold, held and left, the same numbers as text, and how many people came. A canceled session says so and shows no "left".
  5. **A table** of events, or of ticket types when an event is chosen, with a last line that repeats the totals. An event's title leads to its own report with the same period.
  6. **"Download CSV"** with the filters that are on the screen now, and one line about what it contains.
- **Nothing to show** has three different texts: a host without a published event, a period without any row, and a site whose database is not ready.
- **Lab screens:** all events, one event with several sessions, one with a canceled session and open refunds, a net below zero, a whole year, no rows, no events, and not ready yet. Add them to `src/app/lab/screens.tsx` and the address to `lab-frame.tsx`.
- **Tests:** `tests/lab/reports.spec.ts` for the screens, `tests/flow/reports.spec.ts` now also through the page, the unit tests for navigation, and the page in `tests/flow/accessibility.spec.ts`.

**How the chart has to be.** Draw it with plain elements or SVG and no package. One colour for bars above zero, and below the zero line for a net that is negative. The axis starts at zero and has three or four round labels in BDT. Bars are not a tab stop each: a screen reader gets one sentence with the total and the best day, and "Show as table" opens the same numbers in a `RecordTable`. Do not tell anything by colour alone, also not sold, held and left: give each a pattern or a direct label. Take colours only from tokens in `src/app/globals.css`. If you need a new one, define it for both themes and add it to `tests/unit/theme.test.ts`.

**Facts that will catch you out**

- Pages under `/host` share `src/components/workspace.tsx`, and the menu takes part of the width. Use container queries, not window sizes.
- `currentHref` picks the longest address that fits, so `/host/reports` is marked and `/host` is not. A test in `tests/unit/navigation.test.ts` lists the menu.
- `bdt()` leaves out empty decimals. In a column that lines up, 500 and 499.50 look wrong together, so decide once and use tabular figures.
- "Today" is a Dhaka day, also when the server or the browser runs in another time zone. Decide it once, on the server.
- A wrong or old address, for example dates the wrong way round or a period that is too long, shows the last 30 days and says so. It does not end in an error page. An event that is not theirs is a 404.
- `/host` has a `loading.tsx`. Changing a filter must not make the page jump to its top.

**Done when**

- It works by keyboard alone, by touch at 390 px and with JavaScript off, and tests prove it.
- Screenshots of every state exist in both themes from `npm run lab:shots`, you have looked at them, and nothing scrolls sideways at 360 px.
- BDT 0, BDT 1,234,567.50, a negative net, a very long title and a Bangla title look right.
- `npm run test:lab`, `test:e2e` and `test:flow` pass.

---

# Phase 4: The final check

**Goal:** the whole feature stands up to a stranger, and the team can show it to the faculty.

**Do**

1. **Review the whole diff** against `main` as somebody who wants to find faults: every rule, every state and every sentence on screen. Fix what you find, with a test for each.
2. **Try to break it.** With two hosts, a customer and an administrator signed in, try to read another host's numbers over the page, the API, the file and direct database calls. Buy and refund while a report is read, and check that each answer still adds up. Try periods of 1, 31, 32, 183, 184 and 366 days, the turn of a year and 29 February.
3. **The demo world,** `scripts/demo-world.mjs`: everything there is bought in one minute, so the chart would have one bar. Give the stand-in one more path beside `/stand-in/seed` that moves the sale of a booking some days into the past, use it for several bookings, and say in a comment that this is the only thing there that the real site cannot do. Let people in at the door for one event. Visit the page in `scripts/demo-site.mjs`.
4. **`docs/host-reports/OWNER-NOTE.md`,** like `docs/ticket-transfer/OWNER-NOTE.md`: what it changes, how to try it, how to apply it step by step with a backup and a query that shows what is applied, how to check it, and that the order of site and migration does not matter.
5. **`docs/host-reports/RESULT.md`,** like the one for F20: what was built, a table with the evidence for each rule, every check with its result, what was not tested, known limits, a faculty demo of three minutes that needs only `npm run demo:local` and adds up the file in a spreadsheet, and the text for the SRS. The rows for section 9 of the SRS (AI tool usage) go into your final report and not into this file.
6. **Update** `AGENTS.md` (F18 works only where the migration is applied), `CLAUDE.md` (at most four lines that somebody will need later), `README.md` and `docs/api.md`.

**Done when**

- All suites pass, and `RESULT.md` has the numbers. What did not run is listed as not run.
- A script has walked through the demo at 390 px and 1440 px, and the numbers on the page equal the sum of the file.
- Everything is committed. Do not push yet: F24 comes next, on the same branch.
