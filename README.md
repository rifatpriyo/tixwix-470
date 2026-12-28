# TixWix

**CSE470 · Sprint 1 Divisions 1–2, Sprint 2 Divisions 1–2, and Sprint 3 Division 1**

**Live site:** <https://tixwix-470.vercel.app>. Payments are a demo and take no real money.

TixWix supports **approved host → event draft → correction → resubmission → administrator publication → public discovery**, building on Division 1 registration, roles, host verification and dashboards.

![The home page: a stage with the next events, and a search box](docs/images/homepage.png)

![The event page: a hall of 400 seats in 3D, with two seats chosen](docs/images/hall.png)

![On a phone: the seat map, a ticket with its QR code, and the answer at the door](docs/images/phone.png)

The events in these pictures are invented. [What the redesign changed, how it was tested and what is untested](docs/ui-overhaul/RESULT.md) is recorded separately.

The Sprint 1 migrations were applied to development Supabase project `euuastddghdsyodcnfhp`. The Sprint 2 handoffs describe verification against isolated databases. Review and apply the Sprint 2 migrations to an isolated demo stack to exercise the reservation and payment workflows. The site is published on Vercel from `main`: see [Setup](docs/setup.md#publish-on-vercel).

## Features and scope

- Host workspace with My Events, incomplete drafts, editing, private poster uploads and separate submission.
- Event description/category, venue/address/city, Dhaka session times, BDT ticket price and capacity.
- Admin review queue, required correction feedback, resubmission, approval/publication and review history.
- Pending events are read-only. Saving published edits withdraws them atomically; stale/concurrent decisions return 409.
- Public homepage catalogue, title/category/city/date filters, URL persistence, bounded pagination, starting prices and refreshable details.
- Server identity checks, protected database roles, RLS, restricted grants, transactional writes and immutable private Storage objects.
- Session-specific seat and general-admission holds, event-scoped promo campaigns, signed demo payment results, and per-admission QR tickets with one-time check-in.
- Customer cancellations and refunds, operational session changes, timed waitlist offers, and an in-app inbox whose notices also go out by email. See the [Sprint 3 handoff](docs/sprint-3-division-1.md) for demo and worker setup, and [notices by email](docs/email-notices.md).
- Giving a ticket to somebody else by email address: an offer with a link, a new code for the new holder, and refunds that stay with the buyer.
- Reports for hosts: sales, refunds and visitors for a period, what is sold, held and left right now, and a CSV file that adds up to the page.
- JSON APIs shared by the website and a future Flutter client.

**F1 and the Division 2 F17 event moderation workflow are implemented. F5 is complete in this code** but its price, availability, date range and sort controls stay hidden until the project owner applies `supabase/migrations/20261222140000_catalogue_filters.sql`. Without it the older search keeps working. **F2 is complete in this code**: a hall can have several sections, a balcony, several prices and up to 600 seats. It needs `supabase/migrations/20261223090000_seating_sections.sql`; until the owner applies it, the host editor offers one section of up to 8 rows of 12 seats. See the [note for the owner](docs/seating-sections.md). **F20 is complete in this code**: a ticket can be given to somebody else, and its old code stops working. It needs `supabase/migrations/20261224090000_ticket_transfers.sql`; until the owner applies it, "Send ticket" is not shown. See the [owner's note](docs/ticket-transfer/OWNER-NOTE.md), which also says why "Confirm email" has to be on. **F18 is complete in this code**: a host reads tickets sold, net sales, refunds and visitors for any period, sees how full each session is, and downloads the rows as a CSV file. It needs `supabase/migrations/20261226090000_host_reports.sql`; until the owner applies it, the page says that reports are not ready. See the [owner's note](docs/host-reports/OWNER-NOTE.md). **F24 is complete in this code**: people who were let in at the door review an event once it is over, everybody reads the stars, and an administrator decides about reported reviews. It needs `supabase/migrations/20261227090000_attendee_ratings.sql`; until the owner applies it, nothing about reviews is shown. See the [owner's note](docs/attendee-reviews/OWNER-NOTE.md), which also says what becomes public about a customer. **F22 is complete in this code**: a host makes an event private and invites guests by email address, and only a guest who accepted can see it and buy, up to a limit. It needs `supabase/migrations/20261228090000_private_events.sql`; until the owner applies it, every event is public. See [its document](docs/private-events.md). **F25 is complete in this code** as a record without real money: a host sees earnings and requests payouts, and an administrator approves or rejects them. It needs `supabase/migrations/20261229090000_host_payouts.sql`; until the owner applies it, the menu does not show it. See [its document](docs/host-payouts.md). **F3 and F4 are complete in this code**: an event has up to 20 showtimes in one hall, two events cannot have the same hall at the same time, and a host sets ticket types with sale dates and a limit per customer. They need `supabase/migrations/20261230090000_showtimes_and_sales_rules.sql`; until the owner applies it, the editor handles one showtime and one ticket type. See [their document](docs/showtimes-and-sales-rules.md). **F19 and F23 are complete in this code**: a buyer reports a problem with a booking to its host and can pass it on to an administrator, and purchases earn points that pay for a part of a later one. They need `supabase/migrations/20261231090000_complaints_and_points.sql`; until the owner applies it, nothing about either is shown. See [their document](docs/complaints-and-points.md). **F27 is complete in this code**: an AI assistant answers questions about an event from its own information, names its sources, and leads to a refund or a complaint that the customer confirms. It needs a DeepSeek key and `supabase/migrations/20270101090000_event_assistant.sql`; without them it is not shown. See [its document](docs/assistant.md). Sprint 2 Division 2 implements F8 and F10–F12, with signed demo payments for F9. A real gateway remains outstanding under F9. See the [checkout and admission handoff](docs/sprint-2-division-2.md) for setup, verification, and a faculty demo.

## Architecture

Next.js 16 App Router, Node.js Route Handlers, TypeScript, React 19, Tailwind CSS 4, shadcn/ui and Supabase PostgreSQL/Auth/Storage.

| Layer              | Location                                  |
| ------------------ | ----------------------------------------- |
| Views              | `src/app`, `src/components`               |
| Controllers        | `src/controllers`                         |
| Business workflows | `src/services`                            |
| Persistence        | `src/repositories`, `supabase/migrations` |

Authorization uses verified caller identity and protected database roles. Most application requests use the publishable key and caller identity. The opt-in demo callback uses a server-only Supabase key after verifying the signature. Public output excludes organizer contacts and moderation notes.

## Try it without Supabase

Use Node **22.23.4** from `.nvmrc` or supported Node **24 LTS**. Stop any development server first.

```powershell
npm ci
npm run demo:local
```

This starts the whole site at [http://127.0.0.1:3000](http://127.0.0.1:3000) with invented events, bookings and accounts for a customer, two hosts and an administrator. It prints the accounts and their password when it is ready. It needs no project and no keys. The database is this project's own migrations in an embedded PostgreSQL, held in memory, so everything is gone when you press Ctrl+C. `tests/support/stand-in.mjs` answers in place of Supabase, so it does not show that hosted Supabase works.

## Run locally

Use the same Node version with your own Supabase project.

```powershell
npm ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

The ignored local configuration needs:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
APP_URL=http://127.0.0.1:3000
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Configure the application for a local or isolated Supabase project. Use `supabase migration up --local` after starting the local stack. This applies the reservation and checkout migrations in order. See [setup](docs/setup.md) for Auth and administrator bootstrap and the [Sprint 2 Division 2 handoff](docs/sprint-2-division-2.md) for the seed, demo payment settings, and browser checks.

Check `node -v` first. On an older version, such as 22.11, `npm test` and `npm run dev` stop with errors about `require()` of an ES module. If the development server still shows such an error after you update Node, delete the generated `.next/dev` folder.

## Verification

```powershell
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

The [Division 2 report](docs/sprint-1-division-2.md) records actual results and opt-in hosted integration/browser commands. Mocked identity and embedded PostgreSQL tests are distinguished from real Supabase tests; skipped suites are not passes. Run a production build before browser checks and free port 3000 first. `npm run test:flow` books, pays for, shows and refunds tickets in the real app. It also takes an event from a host's first draft through review to a ticket scanned at the door. It uses the migrations in an embedded database behind a small stand-in for Supabase, so it needs no project or keys and proves nothing about hosted Supabase. Stop the development server before it. `npm run test:flow:older` does a part of that on a database without the newest migration. The browser tests also scan the main pages for accessibility faults with axe: signed-out pages in `npm run test:e2e`, signed-in pages in `npm run test:flow`, both in light and dark. Reports, credentials and local configuration remain ignored.

## Design lab

`npm run dev` also serves [/lab](http://127.0.0.1:3000/lab): every interface component and main screen, drawn from fixtures in `src/app/lab`. It sends nothing to the API, and production builds leave it out. With the development server running, `npm run lab:shots` saves every screen in both themes to `.qa/lab` and fails on sideways scrolling, browser errors or a request that leaves the lab. `npm run test:lab` tests how the public, booking, account, host, administration and check-in screens behave there, with an accessibility scan. It needs no database, and starts the development server if none is running. `npm run lab:hall` photographs the 3D hall in every room, size and view to `.qa/hall`, and prints its draw calls and frame times with the graphics card they came from.

## Faculty demonstration

There is a [five-minute script](docs/ui-overhaul/RESULT.md#five-minute-faculty-demo) that needs only `npm run demo:local`. It covers finding an event, the 3D hall, payment, tickets, a host's correction, review and the door. A [four-minute script](docs/ticket-transfer/RESULT.md#four-minute-faculty-demo) shows how a ticket changes hands, from the offer to the door and the refund. A [three-minute script](docs/host-reports/RESULT.md#three-minute-faculty-demo) shows a host's report and adds up its file.

The steps below show drafts and moderation on a real Supabase project. Use separate approved-host and admin browser profiles, plus an incognito visitor.

1. At `/host`, create **Dhaka Unplugged**. Save only the title, leave, and reopen to show draft persistence.
2. Complete a Concert event in Dhaka with a future Dhaka schedule, poster, **BDT 500 General Admission** ticket and positive capacity. Save, then submit separately.
3. At `/admin/events`, request an entrance clarification with feedback.
4. As host, show the feedback, correct the address, save, and resubmit.
5. As admin, approve and publish. As visitor, combine title/category/location/date filters at `/events`, open the result, show the price, and refresh its URL.
6. Open the host editor to show publication is unchanged; save an edit and demonstrate disappearance from search and the unavailable screen at the old public URL.

Full instructions: [Division 2 handoff](docs/sprint-1-division-2.md).

## Documentation

| Document                                                            | Purpose                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [Redesign result](docs/ui-overhaul/RESULT.md)                       | What changed, evidence, what is untested, and a faculty demo        |
| [Halls with sections](docs/seating-sections.md)                     | What the seating migration changes, and how to try and apply it     |
| [Giving a ticket away](docs/ticket-transfer/RESULT.md)              | F20: what was built, evidence, what is untested, and a faculty demo |
| [Ticket transfer, owner's note](docs/ticket-transfer/OWNER-NOTE.md) | How to apply and check its migration                                |
| [Reports for hosts](docs/host-reports/RESULT.md)                    | F18: what was built, evidence, what is untested, and a faculty demo |
| [Reports, owner's note](docs/host-reports/OWNER-NOTE.md)            | How to apply and check its migration                                |
| [Reviews by attendees](docs/attendee-reviews/RESULT.md)             | F24: what was built, evidence, what is untested, and a faculty demo |
| [Reviews, owner's note](docs/attendee-reviews/OWNER-NOTE.md)        | How to apply and check its migration                                |
| [Private events](docs/private-events.md)                            | F22: what it does, what was tested, and how to apply its migration  |
| [Showtimes and sales rules](docs/showtimes-and-sales-rules.md)      | F3 and F4: the same for halls, ticket types and limits              |
| [Payments and payouts](docs/payments-and-payouts.md)                | Test accounts, receipts, statements, and the promo code SOSB        |
| [The assistant](docs/assistant.md)                                  | F27: what it does, what is sent to DeepSeek, and what was tested    |
| [Notices by email](docs/email-notices.md)                           | F16: what is sent, the settings, the schedule, and what was tested  |
| [Earnings and payouts](docs/host-payouts.md)                        | F25: what it does, what was tested, and how to apply its migration  |
| [Sprint 2 Division 2](docs/sprint-2-division-2.md)                  | Demo payments, promos, tickets, check-in, and API contracts         |
| [Sprint 2 Division 1](docs/sprint-2-division-1.md)                  | Seating, preview, and reservation handoff                           |
| [Division 2 progress](docs/sprint-1-division-2.md)                  | Scope, migrations, verification and faculty demo                    |
| [Event JSON API](docs/division-2-api.md)                            | Endpoints, payloads, errors, permissions and publication rules      |
| [Division 1 handoff](docs/sprint-1-division-1.md)                   | Historical account and host-verification record                     |
| [Account/host API](docs/api.md)                                     | Existing Division 1 contract                                        |
| [Setup](docs/setup.md)                                              | Auth, bootstrap and the site on Vercel                              |
| [Architecture](docs/architecture.md)                                | Original MVC mapping                                                |
| [The stadium](docs/stadium.md)                                      | The 3D football stadium: seats, scenery, speed and its licence      |
| [Assets](docs/assets.md)                                            | Imagery and font provenance                                         |

## Licence of the stadium

The 3D stadium in [`src/lib/hall/stadium`](src/lib/hall/stadium) is adapted from [StadiView](https://github.com/thebuggeddev/football-stadium). That folder has its own licence, the [PolyForm Noncommercial License 1.0.0](src/lib/hall/stadium/LICENSE.md), and is for **noncommercial use only**. A real ticket business needs a commercial licence from its author, or has to replace the folder.

Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>

**Maintainer:** [Rifat Sadeq Priyo](https://github.com/rifatpriyo) · **Course:** CSE470

## Sprint 2 Division 1

### Session contributions — 19 November 2026

Implemented by [mercyous14](https://github.com/mercyous14), extending the team's existing event creation, moderation and discovery workflows:

- Session-specific numbered seats and general-admission inventory, with host controls for assigning a small concert-hall layout.
- Keyboard-accessible seat selection and an on-demand 3D hall built with Three.js from the event's own seats: a concert hall, cinema, comedy club, football stadium or auditorium by category. Visitors can look round it, take a tour, pick seats, see the approximate view from any seat and compare two. The seat map keeps working when 3D is unavailable.
- Atomic 10-minute reservations with pending checkout, stored BDT price breakdowns, retry protection, refresh recovery, cancellation and database-clock expiry.
- Availability updates, owner-only reservation access, and safeguards against host edits that would invalidate allocated inventory.
- JSON APIs for future Flutter/payment integration, an additive migration, reproducible local demo data, and database/browser verification.

**Verification:** lint, TypeScript and the production build passed; 42 unit/embedded-database tests, 13 native PostgreSQL checks, 12 desktop/mobile browser tests and 2 preview checks passed. The successful browser run used `npm run test:e2e -- --workers=1 --timeout=90000`. Four real Supabase integration tests and the authenticated two-customer browser test were skipped because local services and credentials were unavailable; those are not passes.

**Migration:** `supabase/migrations/20261117164313_session_reservations.sql`. Apply it only after reviewing the target database's existing migration history. This session did not modify the shared Supabase database.

Read the [reservation handoff](docs/sprint-2-division-1.md) for the Division 1 two-browser demo, API contracts, and Windows test-path workaround. F6/F7 are implemented with the verification limits above. The [Division 2 handoff](docs/sprint-2-division-2.md) covers payment confirmation, digital tickets, and QR check-in.
