@AGENTS.md

## Design system: "House lights"

- Two themes share one set of tokens in `src/app/globals.css`. Dark ("lights down") is the default; the `tixwix-lights` cookie picks the other on the server. Use token classes (`bg-card`, `text-muted-foreground`, `border-input`), never a raw colour. `tests/unit/theme.test.ts` checks contrast.
- `border` only separates. `border-input` marks a control or anything else that must be seen.
- Buttons are always the action colour. An event's own colour comes from `data-category` on a parent, then `text-event` or `border-event`.
- Build with `src/components/ui`. `StubCard` is only for a real ticket or order summary.
- Set `lang={textLang(text)}` on titles and descriptions people write, and add no negative letter spacing: both matter for Bangla.
- Look at your work in `/lab` on the dev server. Add new screens and states to `src/app/lab/screens.tsx`, then run `npm run lab:shots`. Lab routes end in `.lab.tsx` so production leaves them out. Do not add a lab `layout` file.
- `npm run test:lab` checks how those screens behave, and scans them for accessibility faults. Add a test when you add behaviour.
- Lab screens can be used, not only looked at. `/lab/event?reserve=401`, `409` or `offline` sets how asking for seats ends, and the buttons on the checkout screens lead to the next state. `lab-frame.tsx` gives all those answers.
- The seat map, the hall and the side panel share one selection, kept in `seat-booking.tsx`. Choosing seats together, the nearest free seat and arrow keys are pure functions in `src/lib/best-seats.ts` and `src/lib/seat-map.ts`.
- A ticket's code sits on `.qr`, white in both themes, with its four modules of margin. The tests read it with `jsqr`. The door view and `src/lib/ticket-document.ts` follow the same ticket design.
- Pages under `/dashboard`, `/host`, `/admin`, `/manage` and `/check-in` share `src/components/workspace.tsx`. Start each with `PageHeader`, list records with `RecordTable` (cards when narrow) and size things with container queries (`@3xl:`), because the menu takes part of the width. In the lab, wrap such a screen in `work("/its/address", …)`.
- What the host editor knows about a draft (sections, what is missing, the public card, the hall) is pure in `src/lib/event-draft.ts`. Unsaved changes live in `sessionStorage` (`src/lib/saved-draft.ts`).
- A hall's plan is pure in `src/lib/seating.ts`: limits, templates and what is wrong with a plan. The limits are also in `save_seating`, so change both. `src/lib/arrangement.ts` places sections for the map and the 3D hall alike. `seating-editor.tsx` is the editor; `seating-basic.tsx` is the older one, for a database without `20261223090000_seating_sections.sql`.
- Two sections can both have a seat A1. Name the section with the seat when a hall has more than one, and compare seats by id, never by label.
- Rows on the map curve only while the whole map fits. When it scrolls sideways they are straight (`data-straight`), so that the row letters stay beside their rows.
- The host editor has one `role="status"`. Use `aria-live="polite"` for anything else that announces itself there.
- The door is `check-in-panel.tsx`, `qr-scanner.tsx` and `door-result.tsx`, with its words and times in `src/lib/check-in.ts`. The camera stays on between tickets. The count is for one device only: the database keeps no total. In the lab a code's first letter picks the answer (`work-answers.ts`); `tests/support/camera.ts` is a camera for tests.
- When a button disappears after its work, move the focus to what replaced it. `checkout-panel.tsx` and `booking-care.tsx` show how.
- `npm run test:flow` books, pays and refunds in the real app, by keyboard and by touch, and follows an event from its first draft to the door. Stop the development server first. `tests/support/stand-in.mjs` answers in place of Supabase, so add to it when the app makes a new kind of call.
- The 3D hall is `src/lib/hall`: plain three.js, no React, wrapped by `src/components/seat-preview.tsx`. Decide positions and cameras in `layout.ts`, `dims.ts` and `camera.ts`, which are pure and unit tested. Seats change in place; never rebuild the scene for new availability. Add static shapes through `Kit` so that they merge: the whole hall must stay under 60 draw calls. After any change run `npm run lab:hall`, which also measures 600 seats, and look at `.qa/hall`.
- Give a bar that sticks to the bottom of the window the class `bottom-bar`: the page then keeps what the keyboard reaches clear of it. A row that scrolls sideways is a `ScrollStrip`. A tick box or radio button is `Checkbox`, never a bare `<input>`.
- Page weight is watched. Import a Radix part from its own path (`radix-ui/dialog`), and keep zod out of a page that checks no form. That is why `src/lib/event-schemas.ts` is apart from `events.ts`.
- `npm run demo:local` runs the whole site with invented events, bookings and accounts, and no Supabase. `scripts/demo-world.mjs` fills it through the site's own steps. `tests/flow/accessibility.spec.ts` scans the signed-in pages of that same world, and `tests/e2e/accessibility.spec.ts` the signed-out ones: add a new page to one of them.
- Who has a ticket is `tickets.holder_id`, and nothing else: empty means the buyer. The person who paid is the booking's `customer_id`. Refunds follow the buyer, and codes, reminders and check-in follow the holder. Never send a price, a booking id or the buyer's address to a holder.
- A late or second answer to an offer is a 200 with another `state`. Look at `state`, never at the status. On screen the words are "Send ticket", "offer" and "Passed on", never "transfer".
- In SQL, lock the `events` row first and then read the ticket again (`private.lock_session`). Ask `private.ticket_usable` whether a ticket works. `change_schedule` and `refund_options` wrap an older version named `…_baseline`: change the wrapper. A new function is open to everybody until it is revoked. Race tests in `tests/native` force both orders with a third connection.
- A ticket somebody was given is at `/tickets/:id` and has no booking (`booking_id` is null). `src/lib/my-tickets.ts` puts both kinds in one list. For its event use `eventLook(event_id)`, not `bookingLook`.
- The door's words are in `src/lib/check-in.ts`. In the lab a code that starts with T was passed on, and `?late=accepted` on an offer or a ticket page answers as if somebody had been faster.
- `npm run test:flow:older` is the site on a database without the newest migration. `tests/flow/three-people.spec.ts` has the buyer, the holder and the host in a browser each, and `fourth-person.spec.ts` somebody who must get nothing: add a new request about tickets there.
- A field in a form that only JavaScript sends needs care: pressed before the script is there, the browser puts every named field in the address. A ticket code or an address must not get there.
- Never add a `loading.tsx` above a public page. Its placeholder is all a visitor without JavaScript sees, and an unknown event would answer 200. Private sections have their own.
- The browser tests find controls by accessible name. Read `tests/e2e` and `tests/e2e-live` before renaming one.
