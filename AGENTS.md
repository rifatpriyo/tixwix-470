# TixWix repository instructions

## Current scope

This repository contains Sprint 1 (Divisions 1–3), Sprint 2 (Divisions 1–2) and Sprint 3 Division 1: accounts and host verification, event drafts and moderation, public discovery, numbered and general admission seating with timed reservations, promo codes, signed test payments, QR tickets and check-in, refunds, reschedules, waitlists and an in-app inbox. The handoffs in `docs/` record what was verified and how.

On 29 December 2026 the hosted project had every migration up to `20270103090000_payments_and_payouts.sql`. The fallbacks below are for other databases.

The site is live at <https://tixwix-470.vercel.app>. Vercel publishes `main` after every merge; `docs/setup.md` says what is set where.

F5 (price and availability filters, full sorting) works only where the owner has applied `20261222140000_catalogue_filters.sql`. Elsewhere the site falls back to the older search and hides those controls; keep that fallback.

F2 (sections, a balcony, several prices, up to 600 seats) works only where the owner has applied `20261223090000_seating_sections.sql`. Elsewhere the host gets the older editor for one section of 8 rows of 12 seats, and the older availability answer is drawn as before; keep that fallback. `docs/seating-sections.md` is the note for the owner.

F20 (giving a ticket to somebody else) works only where the owner has applied `20261224090000_ticket_transfers.sql`. Elsewhere tickets have no `transfer` field, the site hides the feature and the requests answer 404 or 503; keep that fallback. `docs/ticket-transfer/OWNER-NOTE.md` is the note for the owner, and `docs/ticket-transfer/RESULT.md` records what was tested and what was not. The rules R1 to R11 are in the `PLAN.md` beside them.

F18 (reports for hosts) works only where the owner has applied `20261226090000_host_reports.sql`. Elsewhere the page says that reports are not ready and both requests answer 503; keep that fallback. `docs/host-reports/OWNER-NOTE.md` is the note for the owner, and `docs/host-reports/RESULT.md` records what was tested and what was not. The rules R1 to R9 are in the `PLAN.md` beside them.

F24 (reviews by people who were there) works only where the owner has applied `20261227090000_attendee_ratings.sql`. Elsewhere the event's page shows nothing about reviews, the two pages say that reviews are not ready, reading them answers 404 or an empty list and writing 503; keep that fallback. `docs/attendee-reviews/OWNER-NOTE.md` is the note for the owner, and `docs/attendee-reviews/RESULT.md` records what was tested and what was not. The rules R1 to R10 are in the `PLAN.md` beside them.

F22 (private events with invited guests) works only where the owner has applied `20261228090000_private_events.sql`. Elsewhere an event has no `visibility` field and the editor, the Guests page and the menu say nothing about it; keep that fallback. `docs/private-events.md` has the rules, what was tested and the steps for the owner.

F25 (host earnings and payouts, without real money) works only where the owner has applied `20261229090000_host_payouts.sql`. Elsewhere the menu hides both pages, their addresses say that payouts are not ready and the requests answer 503; keep that fallback. `docs/host-payouts.md` has the rules, what was tested and the steps for the owner.

Test payment accounts, receipts, payout accounts with statements, and promo codes for the whole site (SOSB) need `20270103090000_payments_and_payouts.sql`. Elsewhere paying and requesting payouts work as before and the site hides the rest; keep that fallback. `docs/payments-and-payouts.md` has the rules and what was tested. The site calls itself "test mode" and has no words about a course or a demo on its pages: `tests/unit/words.test.ts` checks `src`, and `src/lib/test-mode.ts` has the sentences.

F3 (several showtimes, halls, no overlaps) and F4 (several ticket types, sale dates, a limit per customer) work only where the owner has applied `20261230090000_showtimes_and_sales_rules.sql`. Elsewhere an event has no `customer_limit` field and the editor shows one showtime and one ticket type as before (`knowsLists` in `src/lib/events.ts`); keep that fallback. `docs/showtimes-and-sales-rules.md` has the rules, what was tested and the steps for the owner.

F19 (booking complaints) and F23 (loyalty points) work only where the owner has applied `20261231090000_complaints_and_points.sql`. Elsewhere the menu hides the three pages, their addresses say that they are not ready, a booking has no `points` field and the requests answer 503; keep that fallback. The other half of F19, "best seats together", needs no migration. `docs/complaints-and-points.md` has the rules, what was tested and the steps for the owner.

F27 (the AI assistant, with DeepSeek) works only with `DEEPSEEK_API_KEY` and where the owner has applied `20270101090000_event_assistant.sql`. Elsewhere there is no chat and no "Questions and rules" tab, and the requests answer 503; keep that fallback. The key belongs only in `.env.local` and the settings of the host. `docs/assistant.md` says what is sent to DeepSeek, what was tested and how to switch it off.

F16 (notices) also sends each notice of the inbox by email, only with `TIXWIX_EMAIL_USER` and `TIXWIX_EMAIL_PASSWORD` and where the owner has applied `20270102090000_notice_emails.sql`. Elsewhere the worker says that email is off and the pages do not mention it; keep that fallback. The worker's log is public: print counts and codes, never an address. `.github/workflows/notices.yml` runs it. `docs/email-notices.md` has the rules, what was tested and the settings.

Still partial, so do not call it complete: F9 (no real payment gateway).

The interface was redesigned in seven parts. `docs/ui-overhaul/PLAN.md` is the owner's request and describes the design direction. `docs/ui-overhaul/RESULT.md` records what was done, how it was tested and what is still untested: correct it when that changes.

Preserve existing work and unrelated changes. Never reset a shared/production database. Do not commit credentials, `.env.local`, generated browser reports, or privileged keys.

`npm run seed:real` fills a hosted project with real events and made-up customers (`scripts/real-events.mjs` is the data, `scripts/seed-real-events.mjs` the steps). Every account it makes has an address that starts with `tixwix-demo-`; never touch another account with it. Try changes on `tests/support/stand-in.mjs` first, twice with `--write` and once with `--remove`.

The 3D stadium of sports events is adapted from StadiView and has its own licence, for noncommercial use only: `src/lib/hall/stadium/LICENSE.md`. Keep its notices. `docs/stadium.md` describes it.

## Architecture and checks

- Next.js App Router with Node.js Route Handlers, TypeScript, React, Tailwind CSS, shadcn/ui, Supabase PostgreSQL and Auth.
- Views live in `src/app` and `src/components`; controllers in `src/controllers`; business workflows in `src/services`; database operations in `src/repositories` and migrations.
- Validate user identity on the server and read roles from the protected database. Never authorize from client-submitted IDs, roles, or editable Auth metadata.
- Use Node from `.nvmrc` or supported Node 24 LTS.
- Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` for relevant changes. Run `npm run test:e2e` after a production build when UI/routes change.
- Distinguish mocked tests, embedded PostgreSQL tests, and actual Supabase integration tests. `npm run test:flow` runs the real app on an embedded database behind a stand-in for Supabase, so it is not a Supabase test. The real integration suite is opt-in via `SUPABASE_TEST_*` variables; skipped tests are not passes.

## Context7

Use Context7 MCP to fetch current documentation whenever the user asks about a library, framework, SDK, API, CLI tool, or cloud service, including API syntax, configuration, migration, library-specific debugging, setup, and CLI usage. Prefer it over web search for library documentation.

Do not use it for general programming concepts, business logic debugging, code review, refactoring, or scripts from scratch that do not depend on a library/platform API.

1. Start with `resolve-library-id` using the library name and the question, unless the user supplied an exact `/org/project` ID.
2. Pick by name, relevance, snippet coverage, source reputation and benchmark score. Use a version-specific ID when the user specified a version.
3. Call `query-docs` with the selected ID and a specific full question.
4. Use the fetched documentation.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
