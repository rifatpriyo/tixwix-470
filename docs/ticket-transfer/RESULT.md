# Giving a ticket to somebody else (F20): result

Six phases were planned in [PLAN.md](PLAN.md). All six are done. This file records what was built, how it was checked, and what nobody has checked yet. The work was done on 24 December 2026, on the branch `ticket-transfer`.

**The most important limit:** none of this has run against a real Supabase project. It ran on the same migrations in local databases. [The owner's note](OWNER-NOTE.md) says how to apply the migration and check it.

## What was built

| Who       | What they can do now                                                                                                                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buyer     | Press "Send ticket" on a ticket, type an address, share the link, and take the offer back until it is accepted. After that the ticket says "Passed on". If the organizer cancels, the refund for it is still theirs. |
| Recipient | Open the link, with an old account or a new one, and accept or decline. The ticket is then under My tickets, with a new code to show, download or pass on again. No price is shown.                                  |
| Host      | See at the door that an old code was passed on. Before moving a session, see how many tickets go along without a question.                                                                                           |
| An app    | Do all of it over four requests: see [the API](../api.md#giving-a-ticket-to-somebody-else).                                                                                                                          |

The rules are kept by the database, in `supabase/migrations/20261224090000_ticket_transfers.sql`. One column, `tickets.holder_id`, says who has a ticket now. Exchanges (F21) and reviews by people who attended (F24) can build on it.

## Evidence for each rule

"Embedded" is PostgreSQL inside the test (`tests/database/transfers.test.ts`). "Native" is a real local PostgreSQL server with several connections (`tests/native/transfers.mjs`). "App" is the real site in a browser on the embedded database (`tests/flow`).

| Rule                                    | Embedded                                                                                    | Native                                                                  | App                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| R1 The ticket stays in its booking      | "hands a ticket over with a new code, and leaves the booking alone"                         |                                                                         | "a holder never learns what the ticket cost"                                                  |
| R2 An offer goes to an address          | "answers the same whether the address has an account", "tells strangers nothing"            |                                                                         | "somebody without an account gets a ticket", "a fourth person gets nothing"                   |
| R3 What can be offered                  | "refuses to offer a ticket that cannot change hands, and says why"                          | offering against the door and a refund, both orders                     |                                                                                               |
| R4 One open offer, 48 hours, five a day | "keeps one open offer for each ticket"                                                      | two offers at once leave one                                            | "a second tab, a repeated request and an old link"                                            |
| R5 Nothing changes before a yes         | "changes nothing when an offer is declined, taken back or runs out", "closes an open offer" | taking back and declining against accepting                             | "says that it is too late when the ticket was used or refunded meanwhile"                     |
| R6 Accepting is one step                | "hands a ticket over with a new code"                                                       | accepting twice, and against the door, a refund and a move, both orders | "a second tab, a repeated request and an old link"                                            |
| R7 Then it belongs to the holder        | "goes from the buyer to B, to C and back"                                                   |                                                                         | "an existing customer finds the offer, accepts it and passes the ticket on"                   |
| R8 Money stays with the buyer           | "pays only the buyer back", "shows a holder no price"                                       | accepting against a refund, both orders                                 | "only the organizer's cancellation lets the buyer refund"                                     |
| R9 A moved session                      | "moves with the session", "asks a buyer again who said yes before"                          | accepting against a moved session, both orders                          | "a moved session asks the buyer about their own ticket and nobody else"                       |
| R10 The door says why                   | "hands a ticket over with a new code"                                                       |                                                                         | "the old code is refused at the door, and the new one lets its holder in"                     |
| R11 Any order of release                | "look the same after it, and still work" (bookings from before the migration)               |                                                                         | New site, older database: `npm run test:flow:older`. Site of `main`, new database: see below. |

For the second half of R11, the code of `main` at `f45f371` was unpacked into a folder of its own. It got the new migration and the test accounts' email addresses, and nothing else. Its own 10 flow tests passed.

## Checks

All of these ran on 24 December 2026 on this branch, on Windows with Node 24.11.0, after the last change to the code.

| Command                             | What it ran on                                                                    | Result                                           |
| ----------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ |
| `npm run lint`, `npm run typecheck` | The code                                                                          | pass                                             |
| `npm test`                          | Unit tests with mocked answers, and the database rules on embedded PostgreSQL     | 436 pass                                         |
| `npm run test:postgres`             | A native PostgreSQL server; Auth and Storage are scaffolding                      | 52 pass                                          |
| `npm run test:flow`                 | The real app on the stand-in                                                      | 25 pass                                          |
| `npm run test:flow:older`           | The same on a database without this migration                                     | 1 pass                                           |
| `npm run test:lab`                  | Lab screens with invented data; no server work, no database                       | 682 pass, 10 skipped (for the other screen size) |
| `npm run test:e2e`                  | The production build, signed out, reading from the stand-in and not from Supabase | 61 pass, 1 skipped (for phones only)             |
| `npm run test:preview`              | The 3D view alone                                                                 | 5 pass                                           |
| `npm run build`                     | The production build                                                              | pass                                             |
| `npm run test:integration`          | Real Supabase                                                                     | **not run**                                      |

The story in the plan was also walked through on `npm run demo:local` by a script with three separate browsers, at 390 px and 1440 px and in both themes, and the pictures were looked at. axe finds no fault on the new pages in either theme.

`npm run test:e2e` has one test that fails when no Supabase address is set at all: the calendar link then answers 500 and not 503. That is older than this feature and was left alone.

## Faults found in the final pass

1. **The inbox used an event's current name.** A host who is renaming an event has that name approved first. Ticket holders could have read it in a notice before that. They now read the name the ticket was sold under. Fixed in the migration, with a test.
2. **An old answer stayed on the booking.** A buyer who had accepted a new date and then passed on every ticket still read that date after the session moved again. Fixed, with a test.
3. **The same instructions for the sender were written in two places.** They are in one now.

A script and two new tests tried to get at tickets as somebody with no part in them: other people's offers and tickets, the other side's answers, wrong ids, claims about oneself in the request, the database's own tables and functions, an old code, a second tab and repeated requests. They got nothing, and every "not yours" answer is the same as "no such thing".

Found on the way, in older code:

- **Fixed:** a ticket code could end up in the address of the check-in page, when somebody pressed "Check in" before the page's script had loaded.
- **Not fixed:** the sign-in form has the same fault, and there it is the **email address and password**. It is on `main` too, so it needs a change of its own, and soon.

## Not tested

- **The hosted Supabase project,** with its own accounts, its confirmation emails and its worker.
- **Registering with "Confirm email" on.** The stand-in confirms every address at once. The database tests cover an account that has not confirmed yet, but nobody has followed a real confirmation email back to an offer.
- **Real phones,** and the share sheet of a real phone. Touch was tried in an emulated phone browser.
- **A real camera at a door.** The new answer was tested by typing codes, and with an imitation camera for older answers.
- **Safari, Firefox and screen readers.** Everything ran in Chromium.
- **Many people at once,** apart from the races in the native tests.

## Known limits

- TixWix sends no emails. The sender has to share the link.
- Without "Confirm email", anybody can register somebody else's address and accept their offer. See [the owner's note](OWNER-NOTE.md).
- The buyer is not told when a holder passes the ticket on.
- A ticket that comes back after a move the buyer was never asked about has no special refund. The normal refund policy applies.
- A ticket that comes back after the buyer said no to a new date is on hold. The card says why, and the money can still be asked for.
- One offer is for one ticket. A host cannot forbid passing tickets on.

## Four-minute faculty demo

It needs only `npm run demo:local`: no Supabase, no keys, no internet. A script rehearsed it on 24 December 2026 by pressing these buttons.

**Before the class**

1. Check that `node -v` says 22.23.4 or 24. Stop any development server.
2. Run `npm run demo:local` and wait for "TixWix is ready". Leave the terminal open: it shows the password, which is the same for every account.
3. Open three separate browser windows, so that three people can be signed in: `customer@demo.test` (Nusrat), `guest@demo.test` (Arif) and `host@demo.test`. A normal window, a private one and another browser will do.

**0:00 Nusrat gives a ticket away (45 s)**

1. Open My tickets and press "View tickets" for **Two Storeys High**. "Balcony A10" is passed on already.
2. **Copy the code under Stalls F9 now.** After the ticket is accepted it is gone from this page, and the door needs it.
3. Press "Send ticket" on Stalls F9, type `guest@demo.test` and press "Send offer". Say that the answer is the same for an address without an account.
4. Press "Share link", then close the dialog.

**0:45 Arif accepts it (45 s)**

1. Paste the link in Arif's window. It says who it is from and which ticket it is, but no price.
2. Press "Accept ticket", then "Show my ticket". Copy the new code.

**1:30 The door (45 s)**

1. In the host's window, open "Ticket check-in" and choose Two Storeys High.
2. Paste Nusrat's old code and press "Check in". The screen turns red: "This ticket was passed on."
3. Press "Continue", paste Arif's code and check it. The screen turns green and names the seat.

**2:15 Who gets the money (75 s)**

1. Reload Nusrat's page. Stalls F9 is passed on, and under "Changes and refunds" it cannot be chosen.
2. In the host's window, open the event from the Host dashboard, then "Schedule and refund policy". Choose the first session, write a reason, press "Review change" and then "Confirm cancellation".
3. Reload Arif's page: the session is canceled, and the buyer gets the money.
4. Reload Nusrat's page. Balcony A10 can be refunded now, though Arif has it. Stalls F9 cannot, because it was used at the door.

**3:30 What is not finished (30 s)**

No emails are sent yet, and payments are a demo. The migration has been on the hosted project since 26 December 2026.

Press Ctrl+C in the terminal at the end. To repeat the demo, start it again: everything is new.

## For the SRS

**F20, ticket transfer.** A customer who has a valid ticket can offer it to another person by email address. The recipient signs in with an account that has confirmed that address and accepts or declines within 48 hours, and before the session starts. On acceptance the ticket moves to the recipient, a new code is issued and the previous code stops working in the same step. The booking, the payment and the right to a refund stay with the buyer. The door is told when a code was replaced by a transfer.

**Acceptance criterion.** Given a buyer with a valid ticket, when the buyer offers it to an address and the owner of that address accepts, then the ticket appears in the recipient's account with a new code, the new code is accepted at the door once, the old code is refused with the reason that the ticket was passed on, and the buyer cannot refund the ticket unless the organizer cancels the session. This is checked by `tests/flow/three-people.spec.ts`.

**Status.** Complete in the code. It works only where the project owner has applied `20261224090000_ticket_transfers.sql`.

## AI-assisted work

For the AI disclosure section of the SRS.

- **The assistant** (Claude Code, with the model Claude Opus 5.6) wrote the migration, the code, the tests, the lab screens, the demo data and these documents. It ran the checks and took the screenshots.
- **The first draft of the migration** and the plan came as attachments with the request. The draft was reviewed and changed in Phase 1, and then deleted.
- **People** wrote the request, attached the plan with the rules R1 to R11, and decided when each phase began.
- **Not done yet:** no team member's review of this code is recorded. Whoever defends it should read it first. The migration, `src/components/send-ticket.tsx`, `src/components/screens/offer-view.tsx` and `tests/flow/three-people.spec.ts` are the places to start.
