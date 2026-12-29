# Development

[Back to project overview](../README.md) | [Setup](setup.md) | [Architecture](architecture.md)

## The site on your computer

`npm run demo:local` starts the whole site at <http://127.0.0.1:3000> with invented events, bookings and accounts. It prints the accounts and their password when it is ready. The database is this project's own migrations in an embedded PostgreSQL, held in memory. `tests/support/stand-in.mjs` answers in place of Supabase, so it does not show that hosted Supabase works. Stop any other development server first.

Check `node -v` first. On an older version, such as 22.11, `npm test` and `npm run dev` stop with errors about `require()` of an ES module. If the development server still shows such an error after you update Node, delete the generated `.next/dev` folder.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run test:postgres
npm run build
npx playwright install chromium
npm run test:e2e -- --workers=2
npm run test:flow
npm run test:flow:older
```

- Run a production build before the browser checks, and free port 3000.
- `npm run test:flow` books, pays for, shows and refunds tickets in the real app. It also takes an event from a host's first draft through review to a ticket scanned at the door. It uses the migrations in an embedded database behind a small stand-in for Supabase, so it needs no project or keys and proves nothing about hosted Supabase.
- `npm run test:flow:older` does a part of that on a database without the newer migrations.
- The browser tests scan the main pages for accessibility faults with axe, in light and dark: signed-out pages in `test:e2e`, signed-in pages in `test:flow`.
- Tests against a real Supabase project are opt-in: see [Setup](setup.md#verify). Skipped suites are not passes.

## Design lab

`npm run dev` also serves [/lab](http://127.0.0.1:3000/lab): every interface component and main screen, drawn from fixtures in `src/app/lab`. It sends nothing to the API, and production builds leave it out.

With the development server running:

- `npm run lab:shots` saves every screen in both themes to `.qa/lab` and fails on sideways scrolling, browser errors or a request that leaves the lab.
- `npm run lab:hall` photographs the 3D hall in every room, size and view to `.qa/hall`, and prints its draw calls and frame times with the graphics card they came from.

`npm run test:lab` tests how the screens behave there, with an accessibility scan. It starts the development server if none is running.

## Databases without the newest migrations

Every feature that needs a migration stays hidden, or says that it is not ready, until the owner of the database applies it. The search filters need `20261222140000_catalogue_filters.sql`. For the rest, the document of each feature names its migration and the steps: [halls with sections](seating-sections.md), [passing on tickets](ticket-transfer/OWNER-NOTE.md), [reports](host-reports/OWNER-NOTE.md), [reviews](attendee-reviews/OWNER-NOTE.md), [private events](private-events.md), [payouts](host-payouts.md), [showtimes and sales rules](showtimes-and-sales-rules.md), [complaints and points](complaints-and-points.md), [the assistant](assistant.md), [emails](email-notices.md), [payments](payments-and-payouts.md).

## Walkthroughs

- [Five minutes](ui-overhaul/RESULT.md#five-minute-faculty-demo): finding an event, the 3D hall, payment, tickets, a host's correction, review and the door.
- [Four minutes](ticket-transfer/RESULT.md#four-minute-faculty-demo): how a ticket changes hands, from the offer to the door and the refund.
- [Three minutes](host-reports/RESULT.md#three-minute-faculty-demo): a host's report, and adding up its file.

## Records of each part

[Sprint 1, Division 1](sprint-1-division-1.md) · [Sprint 1, Division 2](sprint-1-division-2.md) · [Sprint 2, Division 1](sprint-2-division-1.md) · [Sprint 2, Division 2](sprint-2-division-2.md) · [Sprint 3, Division 1](sprint-3-division-1.md) · [The redesign](ui-overhaul/RESULT.md)
