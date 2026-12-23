# TixWix: ticket transfer between customers (SRS F20)

> **SRS F20:** "The system shall validate transfer eligibility, request recipient acceptance, change ticket ownership, and replace the admission credential."
> **Acceptance:** "After acceptance only the recipient's credential is valid; used or refunded tickets cannot transfer."

It comes next because it is the next open item in your Sprint 3, needs no outside service or key, and because exchanges (F21) and reviews by people who attended (F24) need to know who really has a ticket.

## How to run this (for Theodore)

1. Start from an up-to-date `main` and make a branch: `git switch main`, `git pull`, `git switch -c ticket-transfer`.
2. Save this file as `docs/ticket-transfer/PLAN.md` and the second file as `docs/ticket-transfer/trial-migration.sql`. Commit both.
3. Tell Likhan and Maisha before Phase 1. It replaces the database functions behind refunds, moved sessions and check-in, so nobody else should change those until this is merged.
4. For each phase, open a **new** session in the repository and paste this line with the number of the phase:

   ```
   Read docs/ticket-transfer/PLAN.md. Follow the Shared brief, then do Phase 1 only. Work until every item under "Done when" passes, then stop and report: the test results, the screenshots if there are any, and anything you could not verify.
   ```

   | Phase | What you have at the end                                 | Start Claude Code with                |
   | ----- | -------------------------------------------------------- | ------------------------------------- |
   | 1     | The rules, kept by the database                          | `claude --model opus --effort xhigh`  |
   | 2     | The server and the API                                   | `claude --model opus --effort high`   |
   | 3     | Giving a ticket away                                     | `claude --model opus --effort high`   |
   | 4     | Receiving one                                            | `claude --model opus --effort high`   |
   | 5     | The door, refunds and moved dates, tested as one journey | `claude --model opus --effort xhigh`  |
   | 6     | The final check, the notes and the faculty demo          | `claude --model opus --effort high`   |

5. After each phase, read the report. From Phase 3 on, also try the result yourself: `npm run dev` and `/lab` for every new screen, or `npm run demo:local` for the whole site with invented people. If something is wrong, say so in the same session before you go on. Keep `--effort max` for a phase that is still wrong after a second try.
6. After Phase 6, open one pull request. Applying the migration to the hosted project stays your step, and Phase 6 writes the note for it. The site also works before that: it only hides the new buttons.

---

# Shared brief

Read this first in every session, then only your own phase.

## Goal

Somebody who has a ticket can give it to another person, and the door never lets in two people on one ticket.

The story to keep in mind: Nusrat bought three tickets and wants Arif to have one. On that ticket Nusrat presses "Send ticket", types Arif's email address and shares a link. Arif signs in, sees which ticket it is and who it is from, and accepts. From that moment the ticket is in Arif's account with a new code. The code on Nusrat's phone is dead, and if somebody shows it at the door, the screen turns red and says that the ticket was passed on. Nusrat paid, so if the event is canceled the money still goes back to Nusrat.

Exchanges (F21) and reviews by people who attended (F24) come later and need to know who has a ticket. Keep that in one place, `tickets.holder_id`, so that they can build on it.

## The rules

The **buyer** paid for a ticket. The **holder** has it now. The **sender** offers it, and the **recipient** is offered it. The database enforces R1 to R10. Pages and the API only explain them.

- **R1. The ticket stays in its booking.** Only its holder changes. An empty holder means the buyer. There is no second booking and no price anywhere in this feature.
- **R2. An offer goes to an email address.** The site answers exactly the same whether that address has an account or not. Only an account that has confirmed the address can see or accept the offer, and it may be created after the offer. TixWix sends no emails yet, so the screen always says that the sender has to share the link. The link holds only an id and is useless to anybody else.
- **R3. A ticket can be offered** by the person who has it now, unless it was used, is being refunded, was canceled, is on hold because the date changed, or its session was canceled or has started. Nobody can offer a ticket to their own address.
- **R4. One open offer for each ticket.** It lasts 48 hours and never past the start of the session. One person can offer the same ticket at most five times in 24 hours.
- **R5. Until somebody accepts, nothing changes.** The sender's code still works and the sender can take the offer back. If the ticket is used or refunded, or its session is moved or canceled, the offer closes by itself.
- **R6. Accepting is one step.** The holder changes, the code is replaced and the old code stops working, all together or not at all. Answering twice or too late is not an error: the answer is the offer as it is now.
- **R7. After that, the ticket belongs to the holder.** They see the code, download the ticket, get the reminder, and can pass it on again, also back to the buyer. The buyer sees that it was passed on and the address they typed themselves. The buyer never sees the new code or where the ticket went later, and learns that it was used only if that decides about a refund after the organizer cancels.
- **R8. Money stays with the buyer.** Refunds go only to the buyer. They cannot ask for one for a ticket that somebody else has, except when the organizer cancels: then every unused ticket is refundable. The holder never sees the price, the payment, the promo code or the booking's id.
- **R9. When a session moves,** a ticket that was passed on goes along without a question. Its holder gets a new code, a notice and a new reminder. The buyer's answer to the new date covers only the tickets the buyer still has, and a buyer who has none left is not asked. A ticket that comes back to its buyer follows the booking's own answer again.
- **R10. The door says why.** An old code is answered with "invalid" as before, plus the reason that the ticket was passed on.
- **R11. Any order of release is safe.** The new site works on a database without the migration and hides the feature there. Today's site works on a database with it.

If a rule turns out to be impossible or unsafe, stop and say so. Do not change it quietly.

**Not in this feature:** resale or any price, several tickets in one offer, sending emails (F16), exchanges (F21), and a host setting that forbids transfers.

## The contract

Later phases rely on these names. If you have to change one, change it here too.

**Database functions**, all callable only by a signed-in customer:

| Function                                        | Answers with                                                                                                    | Refuses with                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `offer_ticket(p_ticket uuid, p_email text)`     | The offer. Asking again for the same address gives the same open offer.                                         | `P0002` not your ticket, `PT409` with a sentence to show, `22023` not an address            |
| `ticket_transfer(p_id uuid)`                    | The offer, for the sender and the recipient                                                                     | `P0002` for everybody else, as if it did not exist                                          |
| `respond_to_transfer(p_id uuid, p_action text)` | The offer as it is now. `accept` and `decline` are for the recipient, `cancel` is for the sender.               | `P0002` as above, `42501` the other side's answer                                           |
| `received_tickets(p_page integer)`              | `{ offers, tickets }`: open offers to me, and tickets I was given. 26 rows a page, so that 26 means "more".     | `42501` nobody is signed in. The other functions do this too.                               |

**JSON:**

```ts
type Transfer = {
  id: string;
  role: "sender" | "recipient";
  // "canceled": taken back. "closed": the ticket could no longer change hands.
  state: "pending" | "accepted" | "declined" | "canceled" | "expired" | "closed";
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  to_email: string;
  from_name: string | null;
  ticket_id: string | null; // only for the person who has the ticket now
  event_id: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  label: string;
  category_name: string;
  is_numbered: boolean;
  admission_number: number;
};

// Added to Ticket in src/lib/checkout.ts. Everything else in it stays.
type TicketAdditions = {
  event_id?: string;
  booking_id: string | null; // null when you did not buy it
  status: Ticket["status"] | "passed_on"; // what the buyer sees after passing it on
  // Missing on a database without the migration: that is how the site knows.
  transfer?: {
    refusal: string | null; // why it cannot be sent now, as a sentence
    offer: { id: string; to_email: string; expires_at: string } | null;
    passed_to: string | null; // the address you typed, once it was accepted
    received_from: string | null; // a display name, on a ticket you were given
  };
};
// The door: { status: "invalid", reason: "transferred" } for a code that was replaced.
// event_operations: each session also has passed_on, the unused tickets that somebody other than the buyer has.
// notification_inbox: each notice also has ticket_id, transfer_id and event_title.
```

**API**, through the same controllers, checks and private caching as the rest:

| Request                                                               | Answer                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------- |
| `POST /api/tickets/:id/transfer` with `{ email }`                     | 201 `{ transfer }`                                      |
| `GET /api/transfers?page=1`                                           | `{ offers, tickets, page, has_more }`, 25 rows a page   |
| `GET /api/transfers/:id`                                              | `{ transfer }`, or 404                                  |
| `POST /api/transfers/:id` with `{ action }`: accept, decline or cancel | `{ transfer }` as it is now, also when it was too late  |

**Pages:** `/transfers/:id` is one offer, for both sides, and it also opens when nobody is signed in. `/tickets/:id` is for somebody who was given a ticket. A buyer who opens it is sent to `/checkout/<booking>/tickets`.

**Notices**, kind `transfer`:

| When                       | For       | Title                              | Opens      |
| -------------------------- | --------- | ---------------------------------- | ---------- |
| An offer is made           | recipient | Someone wants to give you a ticket | the offer  |
| It is accepted             | recipient | The ticket is yours                | the ticket |
| It is accepted             | sender    | Your ticket was accepted           | the offer  |
| It is declined             | sender    | Your offer was declined            | the ticket |
| Nobody answers in time     | sender    | Your offer ran out                 | the ticket |

**Words on screen.** Use the same few everywhere: "Send ticket", "Send offer", "Waiting for …", "Share link", "Take offer back", "Accept ticket", "Decline", "Passed on". Never "transfer" on a page.

## What has been tried already

On 23 December 2026 the database part was tried in a scratch copy of `main` at `f45f371`. `trial-migration.sql` is that draft. On it, these passed: all 37 embedded and 42 native database tests that existed, 11 new embedded tests, 7 new race checks on a real PostgreSQL server (accepting against the door, a refund, a moved session and taking the offer back, each in both orders), and the 10 flow tests of the unchanged site. Nothing from Phase 2 on has been built, and nothing has run on a hosted Supabase project.

## Facts that matter in every phase

- The hosted project is shared. When it was last looked at, on 22 December 2026, the migrations from `20261203110620` on were missing there. Everything new must therefore cope with a database that does not have it, as the Explore filters and the hall sections already do.
- Email confirmation is off on the hosted project (`docs/setup.md`). There, anybody can register somebody else's address, and R2 is only as strong as that setting. The owner's note has to say so.
- Notices reach the inbox only when the worker runs (`npm run worker:post-purchase`; the demo site runs it every 5 seconds).
- The browser tests find controls by accessible name. Read `tests/lab`, `tests/e2e`, `tests/e2e-live` and `tests/flow` before you rename one.
- An Android app will use the same API later. No rule may live only in a page.

## Working rules

- Read `AGENTS.md` and `CLAUDE.md` first and follow them. Where this plan and the code disagree about a name, the code is right. Where they disagree about behaviour, the rules above are right.
- Never touch the shared Supabase project: no migrations, seeds, resets or writes. Never print or commit `.env.local`.
- Commit in small steps on the current branch. Do not push, merge or deploy.
- Add no package. Everything this needs is installed.
- Never put a ticket code, an address or a price into a log, a URL or an error message.
- Say plainly in your report what ran on mocked answers, on the embedded database, on native PostgreSQL, or not at all. A skipped test is not a pass.

## Checks

Before this feature, `docs/ui-overhaul/RESULT.md` recorded: `npm test` 394 pass, `npm run test:postgres` 42, `npm run test:preview` 5, `npm run test:e2e` 55 and 1 skipped, `npm run test:lab` 470 and 10 skipped, `npm run test:flow` 10.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` in every phase, and the other suites that the phase names. While you fix something, run only the tests that failed, and run the whole suite once at the end. Do not weaken or skip a test to make it pass. An older test may change only where this feature changes what it describes, and your report lists each one.

---

# Phase 1: The rules, kept by the database

**Goal:** R1 to R10 hold in PostgreSQL, even when two people act in the same moment. No page or API changes yet.

Read before you design: `supabase/migrations/20261203110620_checkout_admission.sql` (tickets), `20261204044758_post_purchase.sql` (refunds, moved sessions, notices) and `20261223090000_seating_sections.sql` (the newest `check_in_ticket`). Always build on the newest version of a function.

**Build**

1. **The tests come first.** Write them from the rules, before you open the draft, so that they check it instead of repeating it.
   - `tests/database/transfers.test.ts`, on the embedded database, with at least: the hand-over and who sees which code; an address without an account that registers and confirms later; strangers and unconfirmed accounts; closing on use, refund, move and cancellation; an offer that ran out, was taken back or was declined; five offers in a day; the buyer's refund list before and after the organizer cancels; a moved session for a buyer who has some, or none, of the tickets left; the chain buyer, B, C and back to the buyer; one reminder and one notice for a holder with two tickets; no access for `anon`, `service_role` and direct reads.
   - `tests/native/transfers.mjs`, called from `tests/native/reservations.mjs` like the files beside it: accepting against the door, taking back, declining, accepting twice, a refund, a moved session, and two offers of one ticket.
   - An upgrade test: a booking, a moved session with an open decision and queued notices from before the migration look the same after it and still work.
2. **The migration,** `supabase/migrations/20261224090000_ticket_transfers.sql`. If a newer file exists by then, use a later timestamp. Start from `docs/ticket-transfer/trial-migration.sql`. Review that draft line by line as if a stranger had written it, because you own the result. If the file is missing, write the migration from the rules and the contract.
3. **Email addresses in the test accounts.** `auth.users` in `tests/support/reservation-fixture.sql` has no `email` column, and `register()` in `tests/support/stand-in.mjs` does not store one. Add both.

**Facts that will catch you out**

- Every function that changes tickets, bookings or sessions locks the parent `public.events` row first. Do the same, then read the ticket again, because it may have changed while you waited.
- A race test with `Promise.all` alone proves little here: in the trial, the same side often won every single time. Let a third connection hold the event's row, start one side, wait until `pg_stat_activity` shows it waiting for a lock, start the other side, wait again, then let go. Do that in both orders and check the exact outcome of each.
- A second version of `private.enqueue_notice` with one more optional argument makes every existing call ambiguous. Use another name.
- `change_schedule` drops every queued reminder of the session near its end. A reminder that you queue earlier in the same call is lost, for example from a trigger on `event_sessions`.
- A renamed function keeps its grants. Take them away from the old one, or a signed-in person can call it and go around the new rules.
- PostgreSQL lets you drop `private.ticket_usable` while SQL functions still use it. They fail later, when somebody calls them. Search all migrations for callers.
- A new function can be called by everybody until you revoke it.
- Compare addresses in lower case and only with `auth.users.email` of an account whose `email_confirmed_at` is set. Never use an address or a role that the browser sends about itself. No function in this repository has read `auth.users` while the site runs before, so the owner's note has to include a check of it on the hosted project.

**Done when**

- All new tests pass in `npm test` and `npm run test:postgres`, each race in both orders.
- Every database test that existed still passes, with no expectation changed.
- `npm run test:flow` passes: today's site works unchanged on the new database (one half of R11).
- The report lists R1 to R10 with the test that proves each one, and everything you changed in the draft and why.

---

# Phase 2: The server and the API

**Goal:** everything in this feature can be done over the API, on a database with or without the migration. No new screens yet.

**Build**

- **Types and words.** Extend `Ticket` and `CheckInResult` in `src/lib/checkout.ts`, `Notice` and `SessionOperation` in `src/lib/post-purchase.ts`, and the function list in `src/lib/domain.ts`. Put the `Transfer` type and the pure rules in `src/lib/transfers.ts`. Keep the zod schemas in a file of their own, `src/lib/transfer-schemas.ts`, so that pages without a form do not load zod.
- **The layers.** `src/repositories/transfers.ts`, `src/services/transfers.ts`, `src/controllers/transfers.ts` and the three route files. Follow how the waitlist does it, from `src/app/api/waitlist/route.ts` down.
- **Without the migration** a call to a missing function answers `PGRST202`. Reading then gives empty lists or 404. Writing gives 503 with "Tickets cannot be sent on this site yet." See `src/repositories/reservations.ts` for how the hall sections do it.
- **An address that is not one** is caught by zod and answered under `fields.email`, so that the form can show it beside the field. The database's own check becomes a general message in `checkoutResult`, without a field.
- **My tickets.** In `src/lib/my-tickets.ts`, a ticket that was passed on no longer counts as the buyer's. A booking with none left is neither "called off" nor the next event. Add what a person was given: one entry for each session, however many tickets, sorted together with the bookings by date. `accountHome` picks the next event from both and also returns the open offers. Its `offers` are the waitlist's, so choose another name.
- **The inbox.** `PostPurchaseService.inbox` looks up titles in the visitor's own bookings, which a holder does not have. Keep the title that the database sends.
- **The download** (`ticketDownload`) must work for a holder and refuse everybody else, also the buyer after the ticket was passed on.
- **The host's preview.** `scheduleEffects` in `src/lib/schedule-effects.ts` says that every unused ticket is put on hold when a session moves. With `passed_on` known, say how many go along without a question. Without it, keep today's words.
- **Tests:** unit tests for the pure rules, the controllers and the missing migration; and `tests/flow/transfers.spec.ts`, where three signed-in people do it all over the API: offer, a stranger's 404, accept, the old code refused and the new one accepted at the door.
- **`docs/api.md`:** a section with the four requests, their answers and errors.

**Facts that will catch you out**

- `checkoutResult` turns every code it does not know into 503, also `PGRST202`. Handle that one first.
- `withTickets` reads the tickets of only the first six bookings that are still to come. For the others nothing is known, so say nothing.
- `bookingLook` works only for the buyer. For a holder use `eventLook(event_id)`.
- A late answer comes back with status 200 and another `state`. Tests and pages have to look at the state.

**Done when**

- The flow test passes, and the unit tests cover every status in the contract.
- The same requests on a database without the newest migration give empty lists, 404 and 503, and My tickets, My account, Notifications and the ticket pages open as before (the other half of R11). Add a setting to the stand-in that leaves out the newest migration, and keep this as a test.
- No answer to a holder or a recipient contains a price, a payment, a promo code, the booking's id or the sender's address. A test checks that.

---

# Phase 3: Giving a ticket away

**Goal:** from the ticket to a sent offer in under a minute, without a doubt about what happens to the ticket.

**Build**

- **On the ticket card** (`src/components/ticket-cards.tsx`): "Send ticket" beside "Download ticket", named "Send ticket 2" for a screen reader, as the download is. It is there only when the person can send this ticket: `ticket.transfer` exists, it has no `refusal` and no `offer`, and the status is not `passed_on`. Most cards that cannot be sent already show why. Where a card looks valid and only the session has started, one small line says so.
- **The dialog,** made with `src/components/ui/dialog.tsx`: the ticket it is about, one field for the address, and before the button what will happen, in short sentences. Until they accept, the ticket is yours and your code works. When they accept, they get a new code. Yours stops working, also on a ticket you downloaded, and you cannot undo that. Refunds still go to you, because you paid. Somebody who was given the ticket and sends it on reads instead that refunds go to the buyer. One step is enough, because an offer can be taken back until somebody accepts it.
- **After sending,** in the same dialog: "Waiting for arif@example.com", until when, "Share link" and "Take offer back". Say that TixWix does not send emails yet, so they have to send the link themselves, and that only an account with this address can open it. Use the same words whatever the address is, and announce the change to a screen reader.
- **The card while waiting** keeps its code and shows who it waits for, until when, and the same two actions.
- **The card after it was accepted** has no code and no download. It gets the stamp "Passed on" and the address it went to.
- **Refunds** (`src/components/booking-care.tsx`): the list shows the reason that the database gives. When a chosen ticket is waiting for an answer, the review says that the offer ends too.
- **My tickets:** "2 tickets: D4 and D5. 1 passed on." A booking with none left has the badge "Passed on".
- **Lab screens:** a ticket page with one ticket waiting, one passed on and one valid; the dialog when empty, wrong, sending, refused by the server and sent; My tickets with a booking that was passed on completely. The lab has to answer the new requests: extend the pattern in `src/app/lab/work-answers.ts`, and the addresses in `lab-frame.tsx`.
- **Tests:** `tests/lab/transfers.spec.ts` for the screens, and `tests/flow/transfers.spec.ts` now sends from the page, takes the offer back and sends it again.

**Facts that will catch you out**

- `ShareButton` shares the address of the page it is on. Give it an optional path and text, and keep what the event page does today.
- `usePostPurchaseAction` calls `onSuccess` for every answer without an error and refreshes the page. It does not hand you the answer.
- When a button disappears after its work, the focus goes to what replaced it. The same goes for closing the dialog when its button is gone.
- Tests in `tests/e2e` bundle `BookingCare`, `NotificationCard`, `WaitlistCard` and `CheckInPanel` without Next.js. Only `next/link` and `next/navigation` have a replacement there, and for `CheckInPanel` nothing has. Another import from Next.js breaks them.

**Done when**

- It works by keyboard alone, and by touch at 390 px, and the tests prove both.
- Screenshots of every new state exist in both themes from `npm run lab:shots`, you have looked at them, and nothing scrolls sideways at 360 px.
- A very long address, a Bangla title and a general admission ticket look right.
- `npm run test:lab`, `test:e2e` and `test:flow` pass.

---

# Phase 4: Receiving a ticket

**Goal:** somebody who has never heard of TixWix opens a link, understands it, makes an account and ends up with a ticket that works at the door.

**Build**

- **The offer page,** `src/app/transfers/[id]/page.tsx`, which search engines are told not to index. Each state says what happened and what to do next:

  | State    | The recipient reads                                                                                          | The sender reads                                                       |
  | -------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
  | pending  | Who it is from, the event, date and seat, until when, and what accepting means. "Accept ticket", "Decline".  | Who it waits for and until when. "Share link", "Take offer back".      |
  | accepted | The ticket is yours. "Show my ticket".                                                                       | They have it now, and your old code no longer works.                   |
  | declined | You said no.                                                                                                 | They said no.                                                          |
  | canceled | The sender took it back.                                                                                     | You took it back.                                                      |
  | expired  | It ran out. Ask the sender to offer it again.                                                                | Nobody accepted it in time.                                            |
  | closed   | The ticket can no longer change hands: it was used or refunded, or its session changed.                      | The same.                                                              |

  Before "Accept ticket", say that they get a new code which only they can see, and that refunds go to the person who bought the ticket. Say "It is still yours" to a sender only when `ticket_id` is set, because they may have passed it on since. The same goes for "Show my ticket".

- **Signed out,** the page is the same for every id: a ticket may be waiting, so sign in or create an account with the address it was sent to. Both links lead back to the offer. It must not say whether the offer exists.
- **The wrong account** gets a 404 page that names the address they are signed in with and explains that an offer opens only for the address it was sent to. A wrong id gets the same page.
- **One small celebration.** When the ticket is accepted, it slides into place with the movement that a paid ticket already has (`.ticket-out`). With reduced motion it is simply there. The focus moves to the new heading. Nothing celebrates when the answer came too late.
- **The holder's page,** `src/app/tickets/[id]/page.tsx`: every ticket that this person was given for the same session, with the same cards, the full-screen code, the download and "Send ticket". It says who the ticket is from. It has no prices and no refund section, and says in one line that refunds go to the buyer.
- **My tickets and My account:** waiting offers come first, above the next event, with "See the offer". What a person was given stands among the upcoming and past events with "From Nusrat Jahan", and can be the next event.
- **Notifications:** "Open ticket" when a notice has a `ticket_id`, otherwise "Open offer" when it has a `transfer_id`. Bookings and waitlist entries keep their links.
- **Lab screens and tests** for every state in the table on both sides, signed out, the wrong account, the holder's page with one and three tickets, and the new parts of My tickets, My account and Notifications.
- **Flow test:** a person without an account opens the link, registers, lands on the offer, accepts, and opens the full-screen code. `jsqr` reads it, and the door accepts it.

**Facts that will catch you out**

- `protectedPage()` sends a visitor to `/login` without a way back. The offer page needs `pageContext()` and `withReturn()`. For `/tickets/:id`, give `protectedPage` an optional way back instead of copying it.
- When email confirmation is on, the link in that email leads to `/dashboard`. The waiting offer must be easy to see there.
- `pageContext()` is also empty when Supabase is not configured, as when GitHub runs `npm run test:e2e`. The signed-out page must work then.
- Do not add a `loading.tsx` above these pages (see `CLAUDE.md`).

**Done when**

- The flow test passes, by touch at 390 px, and the journey of an existing customer passes too.
- Every state has screenshots in both themes, and you have looked at them.
- The signed-out page is in `tests/e2e/accessibility.spec.ts`, and the signed-in ones are in `tests/flow/accessibility.spec.ts`. None has a fault.
- `npm run test:lab`, `test:e2e` and `test:flow` pass.

---

# Phase 5: The door, refunds and moved dates, as one journey

**Goal:** the hard cases feel as clear as the easy one, for all three people and for the person at the door.

**Build**

- **The door.** An old code gets a red screen with words of its own: "This ticket was passed on." and "Its new holder has a new code. This one stopped working." In the list of recent checks it says "Passed on". The words belong in `src/lib/check-in.ts`. Without a reason, today's words stay. Add the state to `DoorResultStates` in the lab, and let a code that starts with T give this answer in `work-answers.ts`.
- **The organizer cancels.** The holder reads that the session is canceled and that the buyer gets the money back. The buyer is offered the refund for every unused ticket, also the ones they passed on.
- **The session moves.** The holder sees the new date and a code that works, without a question. The buyer is asked about their own tickets only. The screen says which tickets the answer is about when some were passed on.
- **The ticket comes back** to the buyer after a move: it follows the answer the buyer already gave, and the card says why it is on hold, if it is.
- **The host's operations page** shows the numbers from Phase 2 before the host confirms a change.
- **The demo site** (`scripts/demo-world.mjs`, `scripts/demo-site.mjs`), always through the site's own steps: the customer passes on "Balcony A10" of the 400-seat hall and the guest accepts it, and film seat E7 waits for the guest's answer. Print the guest's account and the link of the waiting offer, and visit the new pages once, so that they are compiled.
- **Flow tests** with three people in the real app:
  1. Send, accept, the old code refused and the new one accepted at the door.
  2. The buyer cannot refund a ticket that was passed on. The organizer cancels, and then the buyer can.
  3. The session moves: the holder's new code works, and the buyer declines and is refunded for their own ticket only.
  4. The buyer uses or refunds the ticket while the offer is open. The recipient's open page says that it is too late when they press "Accept ticket", without an error and without a celebration.

**Done when**

- All four journeys pass in `npm run test:flow`, and so does every older test there.
- `npm run demo:local` starts, and you have walked through the story above in three browser windows at 390 px and 1440 px, in both themes.
- `npm run test:postgres`, `test:lab` and `test:e2e` pass.

---

# Phase 6: Final check and hand-in

**Goal:** find what the earlier phases missed, and leave notes that Theodore, the team and the faculty can use.

1. **Read the whole diff** against `main` as a demanding reviewer who has not seen it. Look for a rule that only a page keeps, an answer that tells too much (codes, prices, booking ids, addresses, whether an account exists), a state without words, two phases that did the same thing differently, code that nothing uses, and a request for each ticket where one would do. Fix what you find, worst first, and list it.
2. **Try to break it** over the API as a fourth person: offers and tickets that are not yours, answers for the other side, wrong ids, an old code, a second tab, a repeated request.
3. **Check R11 again,** in both directions, on the finished code.
4. **Write the owner's note,** `docs/ticket-transfer/OWNER-NOTE.md`, modeled on `docs/seating-sections.md`: what changes, how to try it locally, how to back up, check which migrations are there, apply this one and record it, how to check it with one real offer between two accounts, and what the site does until then. Say clearly that "Confirm email" has to be on before real customers use this, and that the worker has to run for notices.
5. **Write `docs/ticket-transfer/RESULT.md`:** what was built, the evidence for each rule with what it ran on, what nobody has tested yet, the known limits, and a four-minute faculty demo that needs only `npm run demo:local`. In the demo, copy the old code before the ticket is accepted, so that the door can refuse it. Add a paragraph for the SRS (F20 and its acceptance criterion) and a plain list of the AI-assisted work for its disclosure section.
   Known limits to include: no emails; the buyer is not told when a holder passes the ticket on; a ticket that comes back after a move the buyer was never asked about has no special refund.
6. **Update** the scope in `AGENTS.md` (F20 works only where the owner has applied the migration), `README.md`, and `CLAUDE.md` with the few facts that the next session would otherwise learn the hard way.
7. **Delete `docs/ticket-transfer/trial-migration.sql`.** The real migration replaces it.

**Done when**

- Every check in this plan passes on the last commit, and `RESULT.md` gives the numbers and separates what was tested from what was not.
- Somebody who has only the owner's note and `RESULT.md` can apply the migration and give the demo.
- The report ends with the text for one pull request. Do not open it.
