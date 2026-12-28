# UI overhaul: result

Seven parts were planned in [PLAN.md](PLAN.md). All seven are built. This file records what changed, how it was checked, and what nobody has checked yet. Dates are 22 and 23 December 2026, branch `ui-overhaul`.

**The most important limit:** no part of the new booking, payment, ticket, refund or larger-hall work has run against a real Supabase project. It ran on the same migrations in local databases.

## What changed

| Part                    | Result                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundations          | A dark and a light theme from one set of tokens. New header, search, account menu and footer. A design lab at `/lab`, on the development server only. Four existing bugs fixed: a blocked check-in camera, an outdated note on the home page, a 3D scene that was rebuilt on every refresh, and posters sent at full size. |
| 2. Home, Explore, event | Home opens with real upcoming events. Explore has quick dates, price, availability and sorting. The event page has sessions, calendar, sharing and share images.                                                                                                                                                           |
| 3. The 3D hall          | Five rooms drawn in code from the event's own seats. Pick seats in it, see the view from a seat, compare two.                                                                                                                                                                                                              |
| 4. Booking and tickets  | Map and hall share one choice of seats. Best seats together, a hold timer, a clear ending for every payment result, tickets with a QR code, refunds and waitlist.                                                                                                                                                          |
| 5. Working pages        | One frame for account, host, administration and check-in. The host editor shows the public card, the hall and what is missing. Check-in is made for a phone in a dark doorway.                                                                                                                                             |
| 6. Larger halls         | Sections, a balcony, several prices, accessible and blocked seats, up to 600 seats. Needs a migration: see [Halls with sections](../seating-sections.md).                                                                                                                                                                  |
| 7. Final pass           | The faults below, accessibility scans of the real pages, smaller pages, `npm run demo:local`, and this file.                                                                                                                                                                                                               |

## Faults found in the final pass

Every route was opened as a visitor, a customer, a host and an administrator, at 360, 768, 1440 and 1920 px, in both themes, with and without reduced motion. Docker is not installed on this computer, so this used the production build on `tests/support/stand-in.mjs` (the project's migrations in an embedded database, answering in place of Supabase), and `/lab` for states that are hard to reach. Worst first.

### Fixed

1. **The keyboard could reach a control that nobody could see.** The bars at the bottom of the event page, the host editor and the review page covered it. The page now scrolls it clear of the bar.
2. **Posters were slow for a crowd.** Each request resized the same picture again. With 18 people opening 36 posters at once, the last picture took 11.7 s and now takes about 3 s. When storage is down, the answer now says so instead of "not found".
3. **A notification did not say which event it was about,** and My tickets did not say that a moved session was waiting for an answer.
4. **An empty tick box looked disabled in the dark theme.** Tick boxes and radio buttons now come from the theme.
5. **Tablets were cramped.** The header, a wide hall beside its side panel, the Explore filters and a short row of cards did not fit well at 768 px.
6. **Private pages jumped while loading.** The footer was drawn high and then pushed down.
7. **Pages with Bangla text downloaded a 438 KB font.** They now download 152 KB.
8. **Every page carried script it did not use:** all Radix parts, and the form checker on pages without a form.
9. **A hall of 400 seats was laid out twice** when the event page opened.
10. **Lists were in the wrong order.** The reviewer saw sessions unsorted, and seats read A1, A10, A2.
11. **The host editor said "Submit it for review when you are ready" while the button was off.** The hall had unsaved changes, and the message hid the reason. It now gives the reason and a link. The rehearsal of the demo below found this.
12. **Small things:** joining a waitlist asked which ticket when there was only one, and the sign-in and register pages used slogans instead of plain words.

### Still there, and why

- **A busy processor while a page's script downloads.** On a slow connection the browser works at nearly full speed until the script arrives. An empty Next.js 16.4.5 project does the same, so the cause is in the framework. No newer release that fixes it was found.
- **A sold-out event still shows its price and "Choose tickets" at the top.** The ticket section below says that it is sold out and offers the waitlist. The event's own data does not say whether it is sold out, and changing that touches the API shared with the future Flutter app.
- **In the host editor, a tall description box can be partly under the bottom bar,** because it is taller than the space above it. Part of it always stays in view.
- **The editor changes the first session only.** The rest of F4 was not part of this work.
- **Date fields show the browser's own placeholder,** which follows the visitor's language and not the site's.
- **The door count is for one device.** The database keeps no total.
- **`npm audit` lists 11 warnings in development tools,** two of them critical, in Vite. It lists none in what production uses. Vite only comes along with the unit test runner, and nobody starts its network server here. `npm audit fix` crashes on this lock file, so it is left for the next update of the tools.
- **F9 and F19 are partial.** There is no real payment gateway, and the seat finder only offers "best seats together".

## Evidence

"Local" below means a database on this computer that ran the project's own migrations. It is never the hosted Supabase project.

| Check                                                | What it runs on                                                                                                                                                                                              | Result                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `npm run lint`, `npm run typecheck`, `npm run build` | The code                                                                                                                                                                                                     | Pass                                                                  |
| `npm test`: unit tests                               | Functions alone, some with mocked services                                                                                                                                                                   | 357 pass                                                              |
| `npm test`: database tests                           | Embedded PostgreSQL with the real migrations                                                                                                                                                                 | 37 pass                                                               |
| `npm run test:postgres`                              | A real local PostgreSQL server, with several connections at once                                                                                                                                             | 42 pass                                                               |
| `npm run test:preview`                               | The 3D view alone, in Chromium with real WebGL                                                                                                                                                               | 5 pass                                                                |
| `npm run test:e2e`                                   | The production build, signed out. It reads the public events of the project in `.env.local`, which was the hosted one, and changes nothing. Refund, waitlist, inbox and check-in screens use mocked answers. | 55 pass, 1 skipped (for phones only)                                  |
| `npm run test:lab`                                   | Lab screens with invented data. No server work, no database.                                                                                                                                                 | 470 pass, 10 skipped (for the other screen size). See the note below. |
| `npm run test:flow`                                  | The whole app on the stand-in: booking, payment, refund, a 400-seat hall, review, the door                                                                                                                   | 10 pass                                                               |
| `tests/e2e-live`                                     | The same app on the stand-in, **not** on Supabase                                                                                                                                                            | 5 pass                                                                |
| `npm run test:integration`                           | Real Supabase                                                                                                                                                                                                | **4 skipped.** No test project or keys.                               |
| `npm run lab:shots`                                  | 480 pictures of 96 lab screens                                                                                                                                                                               | No sideways scrolling or browser errors                               |
| `npm run lab:hall`                                   | The 3D hall on this computer's graphics chip                                                                                                                                                                 | 60 frames a second in every room                                      |

**Note on the lab tests.** In the full run, two Explore tests failed on both screen sizes. Twelve browsers shared one development server, which took 12 s to answer while it was compiling, and the tests wait 10 s. They passed when they ran alone. After the last change to the host editor, only the tests for the editor, sections, keyboard and accessibility ran again, not the whole suite.

### Accessibility

- **Scans.** axe finds no fault of any level on 6 signed-out pages of the production build and 23 signed-in pages, in both themes. The lab suite scans every lab screen in both themes on a desktop and a phone size. One rule is off for one screen: the loading placeholder has no main heading.
- **Keyboard.** A script pressed Tab through 23 pages at three window sizes and recorded what had focus. Focus follows the reading order, and each control has a visible ring. The hidden controls it found are fault 1 above. The whole booking works by keyboard alone in `npm run test:flow`.
- **Labels and live regions.** The accessibility tree of five main pages was read line by line. This is what a screen reader receives, but no screen reader was used.
- **Zoom.** Every route was opened at the size that 200% and 400% zoom give (640 and 320 px wide). Nothing scrolls sideways or is cut off.

### Speed

Production build on this computer, middle of three visits. "Phone" is a 390 px window with a processor slowed four times and a 1.6 Mbps connection with 150 ms delay. "Before" is the start of Part 7.

| Page                 | Weight on a phone (KB) | Script (KB) | Largest paint on a phone (s) | Page jump on a desktop |
| -------------------- | ---------------------- | ----------- | ---------------------------- | ---------------------- |
| Home                 | 606 → 561              | 320 → 274   | 1.2 → 1.0                    | 0.01                   |
| Explore              | 955 → 592              | 283 → 203   | 2.5 → 0.9                    | 0.00                   |
| Event, 96 seats      | 511 → 465              | 307 → 261   | 1.0 → 0.8                    | 0.00                   |
| Event, 400 seats     | 578 → 532              | 307 → 261   | 0.9 → 0.8                    | 0.00                   |
| Event, no seats      | 495 → 449              | 307 → 261   | 0.8 → 0.9                    | 0.00                   |
| Sign in              | 483 → 403              | 300 → 220   | 0.9                          | 0.00                   |
| My account           | 465 → 386              | 284 → 204   | 1.3                          | 0.00                   |
| My tickets           | 469 → 389              | 284 → 204   | 1.4 → 1.3                    | 0.13 → 0.00            |
| Tickets of a booking | 490 → 437              | 301 → 248   | 1.2 → 1.3                    | 0.17 → 0.00            |
| Checkout             | 483 → 429              | 307 → 253   | 1.2                          | 0.00                   |
| Notifications        | 468 → 416              | 289 → 236   | 0.8 → 1.2                    | 0.00                   |
| Host dashboard       | 950 → 582              | 288 → 207   | 1.5 → 1.4                    | 0.30 → 0.00            |
| Host editor          | 517 → 469              | 333 → 286   | 1.5 → 1.4                    | 0.00                   |
| Schedule and refunds | 490 → 438              | 309 → 259   | 0.8 → 1.3                    | 0.00                   |
| Check-in             | 912 → 578              | 298 → 246   | 1.3                          | 0.00                   |
| Review events        | 495 → 399              | 288 → 204   | 0.8 → 1.2                    | 0.01 → 0.00            |
| Review one event     | 519 → 473              | 330 → 283   | 1.5 → 1.3                    | 0.27 → 0.00            |

Page jump is the browser's layout shift score: 0 is still, and above 0.1 is a visible jump. The other two result columns were measured on the phone. On Notifications, Schedule and refunds, and Review events, the largest paint is later than before, though they start drawing at the same time (0.8 s). The footer used to be drawn first, in view, and counted as the largest thing. Now the page's own heading does. Differences of 0.1 s are within the noise.

- **The largest paint** is 1.4 s or less on every page on the phone, and 0.4 s or less on a desktop.
- **The 400-seat event page** blocked the slowed phone processor for 1.4 s while it opened, and now for 0.7 to 0.8 s.
- **The two worst results** were the page jump on private pages and the size of Explore, the host dashboard and check-in. Both are fixed.
- **three.js** is on none of these pages. The event page downloads it (138 KB) only after "Explore 3D seat view" is pressed.
- **The 3D hall** runs at 60 frames a second in the production build: the middle frame took 16.7 ms and the slowest 16.8 ms, for 96 and 400 seats on a desktop and 400 at phone size. On the development server, all five rooms also ran at 60 frames a second with 600 seats at every quality level, with 13 to 26 draw calls. This computer has an integrated AMD Radeon graphics chip.

## Not tested

- **The hosted Supabase project.** When it was last looked at, on 22 December 2026, four migrations were missing: checkout, refunds and waitlists, Explore filters, and halls with sections. They and the six later ones were applied on 26 December 2026.
- **The integration tests for real Supabase.** They need `SUPABASE_TEST_*` settings and were skipped. The browser tests in `tests/e2e-live` passed only against the stand-in.
- **Real phones and tablets.** Touch, vibration, the phone light and keeping the screen awake were tried in an emulated phone browser.
- **A real camera at a door.** The scanner was tested with an imitation camera that shows real ticket codes.
- **Safari and Firefox.** Everything ran in Chromium.
- **Screen readers,** such as NVDA, VoiceOver or TalkBack.
- **Other graphics cards,** and computers without graphics acceleration beyond one check in Part 3, where the page froze for about a second as the hall opened.
- **Many people at once,** apart from the poster test above and two buyers racing for the same seat.

Tested since then: the checks on GitHub Actions run and pass on `main`. The site is on Vercel, and on 28 December 2026 the home page, Explore and one event with its 3D hall were opened there in Chromium at desktop and phone size, and one seat was booked, paid with the demo payment and refunded.

## Before real people use it

1. Back up any other database and apply every migration in order. The hosted project has them since 26 December 2026. [Halls with sections](../seating-sections.md) has the steps.
2. Schedule the waitlist and notification worker: see [Sprint 3 Division 1](../sprint-3-division-1.md#notification-worker).
3. Replace the posters that `npm run demo:events` or `npm run seed:real` adds: see [Assets](../assets.md#real-events).
4. Choose a payment gateway. Payments are a labelled demo.
5. Try the main journey on one iPhone and one Android phone, and once with a screen reader.

## Five-minute faculty demo

It needs no Supabase, no keys and no internet. It was rehearsed from start to finish on 23 December 2026, by a script that presses these buttons.

**Before the class**

1. Check that `node -v` says 22.23.4 or 24. Stop any development server.
2. Run `npm run demo:local` and wait for "TixWix is ready". This takes about half a minute. Leave the terminal open: it shows the password, which is the same for every account.
3. Open three separate browser windows, so that three people can be signed in: a normal one for the customer, a private one for the host, and another browser or profile for the administrator. Sign in as `host@demo.test` and `admin@demo.test`. Leave the customer signed out.

**0:00 Finding an event (customer, 45 s)**

1. On the home page, press an arrow beside the posters. Switch "House lights" on and off: both themes are one design.
2. Open Explore events. Choose the category Concert, tick "Tickets available" and press "Search events". Point at the address: a search can be shared.
3. Search for "Two Storeys" and open the play **Two Storeys High**.

**0:45 Choosing seats in a hall of 400 (customer, 75 s)**

1. Press "Explore 3D seat view". The room is drawn from this event's own seats, and the 3D library loads only now.
2. Press "Find seats" for two people. It picks two free seats together.
3. Press "My seat" to see the stage from there. Say that it is an illustration, not a measured hall.
4. Press "Map": the same seats are chosen there. The map works with the arrow keys too.

**2:00 Paying (customer, 50 s)**

1. Press "Continue to checkout". The site asks you to sign in. Use `customer@demo.test`. The seats are still chosen, so press "Continue to checkout" again.
2. Point at the timer: the database holds the seats for 10 minutes, and nobody else can take them.
3. Enter the promo code `FERRY10` and press "Apply". BDT 2,400 becomes BDT 2,160.
4. Accept the refund policy, press "Start demo payment", then "Simulate success". Say that no real gateway is connected.
5. Press "View and download tickets". Copy the code under one QR code.

**2:50 A host's correction (host, 50 s)**

1. Open the Host dashboard. **Lantern Parade** is first, with the administrator's feedback.
2. Press "Make the changes". Put a street address and the first gate in "Venue address". Point at the card on the right: it shows what customers will see.
3. Scroll to Seating and choose "Theatre with balcony" to show a hall's plan. Then press "Undo" beside its name: this event stays without numbered seats.
4. Press "Save draft", then "Submit for review".

**3:40 The review (administrator, 35 s)**

1. Open "Review events" and choose Lantern Parade. The page shows what customers would see, and warns that there is no poster.
2. Press "Approve and publish".
3. As the customer, search for "Lantern" in Explore. The event is there.

**4:15 The door (host, 30 s)**

1. Open "Ticket check-in", choose Two Storeys High, paste the code and press "Check in". The screen turns green and names the seat.
2. Press "Continue" and check the same code again. The screen turns amber: the ticket was already used.

**4:45 What is not finished (15 s)**

Payments are a demo. The migrations have been on the hosted project since 26 December 2026. The section "Not tested" above is the honest list.

Press Ctrl+C in the terminal at the end. To repeat the demo, start it again: everything is new.

## AI-assisted work

For the AI disclosure section of the SRS.

- **What the assistant did.** An AI coding assistant did the work in this file: it wrote the code, the tests, the lab, the drawings made in code, the migrations `20261222140000_catalogue_filters.sql` and `20261223090000_seating_sections.sql`, the demo data and these documents. It also ran the checks and took the measurements and screenshots.
- **What people did.** The project owner wrote the request, set the limits, decided when each part began, and chose the real film posters for the hosted demo. The commits are in the owner's name.
- **What has not happened yet.** No team member's review of this code is recorded. Someone who will defend it should read it first. The migrations, `src/lib/hall`, `src/lib/best-seats.ts` and `src/components/seat-booking.tsx` are the places to start.
- **Images.** `public/concert.png` was made with an image generator before this work. [Assets](../assets.md) has its prompt.
- **What this list does not cover.** It says nothing about how the earlier sprints were written. Each member should add their own use of AI tools, and the names of the tools, to the SRS.
