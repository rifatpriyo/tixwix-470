# TixWix UI overhaul: prompts for Claude Code

## How to run this (for Theodore)

1. Save this file in the repo as `docs/ui-overhaul/PLAN.md`. Tell Likhan and Maisha first, because the parts touch screens all three of you built.
2. Start from an up-to-date `main` on a new branch: `git switch -c ui-overhaul`.
3. For each part, open a **new** Claude Code session in the repo: `claude --model opus --effort max`.
4. Paste this, changing only the number:

> Read docs/ui-overhaul/PLAN.md. Follow the Shared brief, then do Part 1 only. Work until every item under "Done when" passes, then stop and show me the screenshots and anything you could not verify.

5. Look at the result in your browser before you start the next part. Run the parts in order. Part 6 changes the database and is the only one you can skip.

`max` is worth it for Parts 3 and 6. For the others `--effort high` is quicker and uses less of your limit.

---

# Shared brief

You are redesigning TixWix, an event ticketing site for Bangladesh (concerts, movies, comedy, sports). It is a CSE470 course project by three students. The backend works and is tested. The interface is plain and says so itself: `docs/assets.md` calls it preliminary. Make it feel like a finished product that people would choose to book with.

This plan is the owner's request for this work. The "Current scope" section of `AGENTS.md` is out of date and does not limit it. Everything else in `AGENTS.md` still applies.

## What we learned from the reference site

The owner likes https://cineverse-blond-nine.vercel.app/, a cinema booking demo. We used it from the home page to the final Pay button, without creating an account. Take the ideas, not the code, artwork, name, posters or gold-on-black look.

**Worth learning from**

- The hero is a 3D ring of posters that you drag. The front one is lit, and the light and accent colour change to match it. One small card under it carries title, facts and the main button.
- Each film page takes its accent colour from the film. A date strip, filters and three shortcuts (next show, closest, best experience) sit above the full list. Showtimes can be cards or a timeline with a "now" line.
- Seat picking is a full-screen 3D hall with a side panel. The panel holds seat classes with price and number left, a "best N seats" button, chosen seats as chips with an eye icon, and a running total with the continue button.
- The camera has presets (overview, from stage, balcony, bird's eye, tour). Hovering a seat shows row, number, class and price. Click picks, double-click flies to that seat's view, and "Back to the hall" returns.
- House lights can be dimmed, which makes the screen the brightest thing in the room.
- On a phone the side panel becomes a bottom sheet and the total stays visible.

**How its 3D hall is built**

- Plain three.js, one canvas, one small seat model drawn many times with `InstancedMesh`, four fabric and wood texture sets, an environment map, and a glow effect in "HD" mode.
- The trailer on the screen is a real YouTube iframe placed in 3D with CSS transforms and lined up with the canvas.

**Where TixWix must be better**

| CineVerse | TixWix |
| --- | --- |
| Seats exist only in the 3D canvas, so keyboard and screen reader users cannot book | A 2D seat map and the 3D hall share one selection, and everything works from either |
| Seats and availability are dummy data | Uses the real seats and live availability we already have |
| "HD" ran at 31 fps on the owner's laptop (AMD integrated graphics) and 75 fps with HD off | Picks quality by measured frame time and draws only when something changes |
| "Bird's eye" is really the balcony view and hides the seats below | A true top view |
| Choosing the Balcony class dims other seats but leaves the balcony off camera | Choosing a category moves the camera to it |
| One hall for everything | The room changes with the event type and the size of the layout |
| About five different carousels on one very long home page | One memorable hero, then calm sections |
| Events, Plays and Sports links go nowhere, and an expired countdown shows 00:00:00:00 next to "Pre-book open" | No dead links, and nothing shown that is not true |
| Escape does not close the trailer, and search opens on top of it | Dialogs trap focus, close on Escape and return focus |

## Design direction: "House lights"

The idea is the moment before a show. The room is dark, the stage is lit, and the interface stays quiet so the event is the brightest thing on screen.

- **Two themes from one set of tokens.** "Lights down" (dark) is the default. "Lights up" keeps today's light palette. A switch in the navigation, labelled "House lights", stores the choice in a cookie so the server renders the right theme with no flash.
- **Dark tokens:** background `#08120F`, surface `#101D19`, raised `#172923`, text `#F0F5F1`, muted text `#9DB3A9`, action `#35D0AC` with `#04211A` text on it, urgency `#FF7A4D`. All text pairs were checked at 5.9:1 or better. For borders that carry meaning (inputs, seats) use something lighter than `#4A6B60`, which only just reaches 3:1 on the background and misses it on surfaces.
- **Light tokens:** keep the values in `src/app/globals.css`. Use `#B8401A` for urgency.
- **Category accents (dark theme):** concert `#B79BFF`, movie `#F2B441`, comedy `#FF8E72`, sports `#74C5F5`, other `#A8D672`. Derive light-theme versions that pass 4.5:1. Accents mark the event and its glow. Buttons stay the action colour everywhere, so people always know what to press.
- **Type:** Anek Bangla (variable, from `@fontsource-variable/anek-bangla`, OFL) for headings, at a condensed width and heavy weight. It draws Latin and Bangla in one design, so Bangla event titles finally look intended. Keep Geist for body text, with Anek Bangla as the fallback for Bangla. The full Bangla file with the width axis is 440 KB, so make sure it loads only on pages that contain Bangla, or use the 156 KB weight-only file.
- **Motif:** the ticket stub, with its notch and perforation. Use it where something really is a ticket or an order summary, not on every card.
- **Motion:** 150 to 250 ms for controls, up to 700 ms for one big moment per page. Animate transform and opacity. With `prefers-reduced-motion`, nothing moves on its own and camera flights become cuts.
- **Words:** plain and short. No invented statistics, reviews, ratings, distances or "selling fast" claims. Show scarcity only from real remaining counts.

Avoid gradient text, glass panels on everything, small uppercase labels above every heading, emoji as icons, and grids of identical cards.

## Facts about this codebase that will catch you out

- **Stack:** Next.js 16.4.5 App Router, React 19.3.1, Tailwind 4, shadcn/ui, three 0.187.0, Supabase. Matching Next.js docs are in `node_modules/next/dist/docs`. React's `<ViewTransition>` works here with no config.
- **Layers:** views in `src/app` and `src/components`, then controllers, services and repositories. Keep business rules out of views. The JSON API is shared with a future Flutter app, so do not change existing response shapes. Adding optional fields is fine.
- **The tests are a contract.** Browser tests find things by accessible name, including "Be part of", "Become a host", "Search by title", "Category" (a native select), "Location (city)", "Date (Asia/Dhaka)", "Sign in to TixWix", "A1, available", "Explore 3D seat view", "Continue to checkout", "General admission quantity" and "Status: pending". Read `tests/e2e` and `tests/e2e-live` before you edit a screen. Keep these names. If a better design needs a new one, change the test in the same commit and say why. Never loosen an assertion to make it pass.
- **One canvas on the event page.** A live test uses `page.locator("canvas")`, which fails if there are two.
- **Some components are bundled outside Next.** The tests bundle `CheckInPanel`, `BookingCare`, `WaitlistCard` and `NotificationCard` with esbuild, and `scripts/verify-preview.mjs` does the same to `seat-preview.tsx`. Those files and whatever they import cannot use CSS imports or server-only modules. The only Next imports they can use are `next/link` and `next/navigation`, and `CheckInPanel` should use none.
- **`src/proxy.ts` runs on every path its matcher does not exclude.** It calls Supabase Auth and sets `no-store`. If you add `.glb`, `.ktx2`, `.svg`, `.avif` or audio files to `public`, add those extensions to the matcher.
- **Availability is polled every 3 seconds and each call locks the event row.** Do not poll faster or from more places.
- **Money is in minor units** (`price_minor`). Use `bdt()` and `dhakaDate()`. Times are Asia/Dhaka.
- **Without Supabase settings, public pages still render, but empty.** Use the design lab from Part 1 to see full screens.

## Working rules

- Read the code you are about to change before you change it. Make a short plan, then carry it out without waiting for approval.
- Commit in small steps on the current branch. Do not push, merge or deploy.
- Never touch the shared Supabase project: no migrations, seeds, resets or writes. Never print or commit `.env.local`.
- Packages you may add: `motion`, `sharp`, `@fontsource-variable/anek-bangla`, `@axe-core/playwright` (dev). Do not add a ready-made seat map, 3D scene or ticketing package, because the course needs faculty approval for a package that supplies a whole feature. Stay with plain three.js.
- Any image, model or texture you add needs a licence that allows it and an entry in `docs/assets.md`. Do not use film posters, artist photos or team logos. For demo content use original artwork made in code.
- Check with your own eyes. Take Playwright screenshots at 1440×900 and 390×844 in both themes, open them, list what looks wrong, fix it, and look again. Do at least two rounds.
- Before you finish, run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` and `npm run test:preview`. Before this work, lint, types and build were clean, with 49 unit tests and 16 browser tests passing. Report skipped live tests as skipped, not passed.

---

# Part 1: Foundations and existing bugs

**Goal:** a design system, a new site frame and a safe place to see every screen, with the known bugs fixed first.

**Fix these first, each with a test where one makes sense**

1. The QR scanner cannot open the camera. `next.config.ts` sends `Permissions-Policy: camera=()` on every page. We confirmed in Chromium that `getUserMedia` is refused with that header and works without it. Allow `camera=(self)`, on `/check-in` only if client-side navigation to that page still works. The current tests replace `getUserMedia`, so they miss this. Add one that checks the real header.
2. The home page says "Event listings and ticket booking are coming in a later release". They exist, so remove it.
3. Posters are sent at full size (up to 5 MB) with `no-store`, so a page of posters downloads all of them on every visit. In `posterImage` in `src/controllers/events.ts`, add an optional width from a short allowed list, resize with `sharp`, and let the browser cache privately when `v` equals the event's current version. Keep the access check as it is, and never make the response publicly cacheable, because a published event can be withdrawn.
4. `seat-preview.tsx` rebuilds its whole WebGL scene whenever the `seats` array changes, and polling makes a new array every 3 seconds. We confirmed it: five refreshes created five extra WebGL contexts. Part 3 replaces this file, so for now only stop the rebuild.

**Build**

- Theme tokens for both themes in `globals.css`, fonts, spacing, radii, shadows, focus style and motion values. Replace hard-coded `bg-white`, grays and hex colours in components with tokens.
- Restyled and extended UI components in `src/components/ui`: button (44 px touch height for main actions), input, select, textarea, badge, card, dialog, sheet, tabs, tooltip, toast, skeleton, empty state, stepper and stub card. Build on `radix-ui`, which is already installed.
- The site frame. The navigation holds the logo, Explore, search, the House lights switch, and an account menu that groups customer, host and admin links by role. It currently shows up to seven items in a row. On phones, use a compact top bar and a menu sheet. Give the footer real links only. Add styled loading, error and not-found pages.
- Search from the navigation: a dialog, also opened with Ctrl K or `/`, that shows matching published events through the existing `/api/events` and goes to `/events?q=` on Enter.
- A design lab at `/lab` that shows every component and the main screens from typed fixtures: 12 or more varied events including two with Bangla titles, one sold out and one with no poster, plus seat layouts of 4×6 and 8×12. It must return 404 in production builds and must never bypass sign-in or touch the database.
- A `CLAUDE.md` containing `@AGENTS.md` and a few lines on the design system. Update the scope section of `AGENTS.md` to match what the repo really contains.

**Done when:** the four bugs are fixed, both themes work with no flash on reload, `/lab` shows every component in every state and is a 404 under `npm start`, no page scrolls sideways at 360 px, and all checks pass.

---

# Part 2: Home, Explore and event pages

**Goal:** someone lands, wants to go to something, and reaches the ticket section in two clicks.

**Home**

- **Hero:** keep the heading "Be part of something live." Beside or beneath it, build TixWix's own signature: a curved row of event posters standing on a dark stage. The centre poster is lit by a spotlight in its accent colour, and a soft reflection fades into the floor. Drag, swipe, arrow keys and buttons all move it. The card below shows the front event's title, date, venue, starting price and one button, "Get tickets". Use CSS 3D transforms, not WebGL, so the page stays light. Server-render the first event so the page makes sense before JavaScript loads.
- With 1 or 2 events, show a single lit poster. With none, use `concert.png` and an honest empty state. Never fill gaps with fake events.
- **Below the hero:** "This week" and "Coming up" from real dates, a category row that links to filtered results, one short strip that shows the 3D seat view with a link to a real event that has mapped seats (leave it out if none exists), and the host section rewritten in fewer words.

**Explore (`/events`)**

- Filters in one bar on desktop and a sheet on phones, with removable chips for active filters and the state kept in the URL. The form must still work without JavaScript. Add quick dates: Today, This weekend, Next 7 days.
- Cards led by the poster, with title, date, venue and "From BDT …". Make date and price easy to compare down a column.
- Finish requirement F5, which is still partial: add price range and availability filters and sorting (soonest, price, newest). The query is the `search_events` database function, so write a new additive migration file and test it against the embedded database. Do not apply it to any hosted project. Until the owner applies it, the page must keep working with the old function and hide the new controls.

**Event page**

- A header built from the event's own poster: blurred and dimmed behind, sharp in front, with the accent taken from the poster on the client and adjusted until it passes contrast. Fall back to the category accent.
- The poster moves from the card into this header with `<ViewTransition>`.
- Show date, time, venue and organiser at a glance, then the description. Show sessions as a date strip with time buttons, not a dropdown. Mark canceled and past sessions clearly. The live tests select sessions through the current control, so update them with care.
- Add a "Get directions" link to a map search for the venue address, "Add to calendar" (.ics), and share.
- A bar with starting price and "Choose seats" stays in reach on phones until the ticket section is visible.
- Page metadata and an Open Graph image per event, using only published data.

**Done when:** all three pages look right in `/lab` data and with zero, one and many events, the hero works by keyboard and with reduced motion, Lighthouse on a production build gives at least 90 for performance and accessibility on the home page (mobile), and all checks pass.

---

# Part 3: The 3D hall

**Goal:** the feature people remember. A believable room built from the event's real seats, where you can sit in any seat before you pay for it.

Build the engine as framework-free TypeScript in `src/lib/hall/` with a thin React wrapper. Replace `src/components/seat-preview.tsx`. Keep its accessible label ("Approximate stage view from A1"), its "Approximate audience view from …" caption and its fallback text, or update `scripts/verify-preview.mjs` and the live test to match.

**Layout from data**

Each seat has `row_index`, `seat_number`, `columns`, `category_id`, `section`, `label` and `available`. Turn that into positions with a pure, unit-tested function. We tested the maths below from 4×6 up to 25×24 seats: no seats overlap, and every row sees the stage edge 12 cm above the heads in front. Units are metres, and the stage front is near z = 1.7.

```ts
const P = { seatPitch: 0.56, rowDepth: 0.95, aisle: 1.2, eye: 1.2, first: 5, clear: 0.12, riserMax: 0.45, curve: 9 };

// Floor height of each row, using the sightline rule real theatres use:
// each row must see the stage edge 12 cm above the heads in front.
function rowHeights(rows: number, stageHeight = 1) {
  const y = [0];
  let eye = P.eye - stageHeight, distance = P.first;
  for (let i = 1; i < rows; i++) {
    const needed = ((eye + P.clear) * (distance + P.rowDepth)) / distance + stageHeight - P.eye;
    y.push(Math.min(y[i - 1] + P.riserMax, Math.max(y[i - 1], needed)));
    eye = y[i] + P.eye - stageHeight;
    distance += P.rowDepth;
  }
  return y;
}

// Curved rows, with a centre aisle once a row has 10 or more seats.
function placeSeat(s: { row_index: number; seat_number: number; columns: number }, y: number[]) {
  let x = (s.seat_number - (s.columns + 1) / 2) * P.seatPitch;
  if (s.columns >= 10) x += ((s.seat_number <= Math.ceil(s.columns / 2) ? -1 : 1) * P.aisle) / 2;
  const radius = P.first + s.row_index * P.rowDepth + P.curve;
  const angle = x / radius;
  return { x: Math.sin(angle) * radius, y: y[s.row_index], z: Math.cos(angle) * radius - P.curve, rotationY: angle };
}
```

Size the room to the layout. A 24-seat event should feel like an intimate room, not a stadium with 24 chairs. Do not add extra seats that are not for sale.

**Rooms**

Build these in code from the event category: concert hall (stage, truss lights, LED wall), cinema (large screen, curtains, acoustic panels), comedy club (low stage, brick back wall, one spotlight), sports (tiered stand facing a floodlit pitch) and a plain auditorium for the rest. They share seats, lighting rig and cameras. Put the event poster on the LED wall or screen as a texture, letterboxed over a blurred copy.

**Look**

- Physically based materials, ACES or AgX tone mapping, a small generated environment map, warm light on the stage, cool fill in the room, step lights along the aisles, and row letters that always face the camera.
- Model the seat in code: cushion, back, two arms and a base with rounded edges, in at most 400 triangles. Our first version used 1,500 per seat, which made 720,000 for a 480-seat hall, so don't start there.
- Colour seats by price category. Taken seats are dark and folded up. Chosen seats glow in the action colour and get a floating label. Never rely on colour alone: folding, outline and the tooltip carry the same facts.
- "House lights" dims the room over about a second and lets the stage and screen carry the light.

**Interaction**

- Camera presets: Overview, From the stage, a true Top view, and My seat. Also a 20-second tour that stops on any input. Flights are curved and eased, and never pass through walls or seats.
- Hover or focus shows row, seat, category, price and state. Click picks. Double-click, or "See the view", flies to the seat at eye height. From a seat, drag to look around within natural limits.
- **Seat facts:** beside each view show the distance to the stage in metres and how far off centre it is, calculated from the model and labelled as approximate.
- **Compare:** pin a second seat and see both views side by side with the price difference. Use one renderer with two viewports, not a second canvas.
- On touch, one finger orbits, two fingers pinch and pan, and the page can still scroll past the hall.

**Performance**

- Draw only when something changes. Pause when hidden or off screen. Update seat state in place when polling returns, without rebuilding the scene.
- Seats use `InstancedMesh`, with under 60 draw calls in total. Load three.js only when the hall opens.
- Three quality levels, chosen from measured frame time and changed quietly at runtime. Low: pixel ratio 1 with no shadows or post effects. Medium: soft contact shadows. High: subtle bloom and pixel ratio up to 2. Aim for 60 fps at medium on integrated laptop graphics.
- Free every geometry, material, texture and render target on unmount. Handle a lost WebGL context by showing the 2D map.

**Done when:** unit tests cover the layout (no overlapping seats, every eye point clears the row ahead at all tested sizes), `/lab` shows all five rooms at 4×6, 8×12 and 20×24, you have looked at screenshots of every preset in every room, ten mounts and unmounts leave no extra WebGL contexts, measured draw calls and frame times are in your report (say if they come from software rendering), and all checks pass.

---

# Part 4: Booking, checkout and tickets

**Goal:** choose, hold, pay and hold the ticket, without ever wondering what happens next. Do not change reservation, payment or refund logic. This part is the interface over working code.

**Seat picking**

- On desktop the hall and map take about two thirds of the width, with a side panel. On phones the panel is a bottom sheet with the total always visible.
- **Hall and Map tabs share one selection.** The Map is accessible HTML or SVG with arrow keys between seats, Enter to pick, and names like "A1, available". Keep the "Explore 3D seat view" button name for opening the hall. Default to Map when WebGL is missing, data saving is on or reduced motion is set.
- **Panel:** session, price categories with real remaining counts, "Best seats together" for a chosen number, chosen seats as removable chips with a view button, general admission steppers, total, and "Continue to checkout".
- **Best seats together** is a pure function with tests. It finds adjacent available seats in one row, scores them by closeness to centre and to the middle rows, respects a chosen category or budget, and explains when there is no match. This is the first half of requirement F19.
- If someone else takes a chosen seat, say which one, remove it and suggest the nearest alternative. Keep the existing retry and idempotency behaviour exactly.
- General admission events get a simple, good-looking quantity picker and no empty hall.
- Selection survives signing in, and the user comes back to the same event and session. Validate the return path on the server as a local path only.

**Checkout**

- Steps: Seats, Review and pay, Tickets. The order summary is a stub card with each seat, discount and total.
- The 10-minute hold is a calm timer that turns to the urgency colour in the last two minutes and is announced to screen readers at 5, 2 and 1 minutes, not every second. When it ends, say so and offer a route back to the same seats.
- Say clearly that payment is a demo. Do not show card fields or the logos of payment services we do not support.
- Keep promo codes, the refund policy checkbox and the payment review message working and easy to find.

**Tickets**

- After payment, one celebratory moment: the stub tears along its perforation and the ticket slides out. With reduced motion, just show it.
- Tickets look like tickets, with event, session, seat, gate details if we have them, and a QR code on a pure white square with its quiet margin in both themes. Tapping it opens a full-screen bright view for the door. Bring the downloadable ticket in `src/lib/ticket-document.ts` into line, and keep it printable and self-contained.
- "My tickets" splits into Upcoming and Past, with the next event first and larger.
- Restyle the refund, reschedule and waitlist screens with the same care. State amounts and consequences before the confirm button.

**Done when:** the whole flow works by keyboard alone and by touch at 390 px, every state has a screenshot from `/lab` (sold out, seat lost, hold expired, payment failed, payment under review, canceled session, refund pending), QR codes from the new ticket design decode with `jsqr` in a test, and all checks pass.

---

# Part 5: Account, host, admin and check-in

**Goal:** the working side of TixWix should feel as considered as the public side, but calmer and denser. People do jobs here.

- **Shared workspace layout:** a side navigation by role on desktop and a menu on phones, page titles with their main action, and consistent tables that become lists on small screens.
- **Account:** next event, unread notifications and waitlist offers first. Profile details after that.
- **Host home:** events grouped by what they need from the host (changes requested, drafts, in review, live), each with one obvious next step.
- **Event editor:** clear sections (Basics, When and where, Tickets, Poster, Seating) with a live preview of the public card, inline errors next to fields, unsaved-changes protection, and a submit checklist that says what is missing. Keep the separate "Save draft" and "Submit for review" actions and their exact names.
- **Seating editor:** as the host changes rows and seats per row, show the map and the 3D room update live. State the limits (8 rows, 12 seats) and explain why a layout with bookings cannot be replaced.
- **Operations and promos:** show the effect of a cancellation or reschedule on customers before it is confirmed.
- **Admin review:** queue on the left, the event as customers will see it on the right, and the decision with feedback always in reach.
- **Check-in:** built for a dark doorway and one hand. Large camera view, a result that fills the screen in green, amber or red with an icon and words, sound and vibration that can be turned off, automatic return to scanning, a count of people checked in this session, and manual entry one tap away. Test it on a real phone if one is available, and say so if not.

**Done when:** every page under `/dashboard`, `/host`, `/admin`, `/manage` and `/check-in` uses the new system in both themes, empty and error states are designed, the accessible names used by the live tests still match, and all checks pass.

---

# Part 6: Larger halls with sections and prices (changes the database)

**Goal:** finish requirement F2 and show the 3D hall at full strength. Today an event can map only one ticket category, with at most 8 rows of 12 seats.

Read these before designing: `supabase/migrations/20261117164313_session_reservations.sql`, the later replacements of the same functions in `20261203110620_checkout_admission.sql` and `20261204044758_post_purchase.sql`, and `docs/sprint-2-division-1.md`. The newest version of each function is the one to build on.

- **One new additive migration.** Support several sections per event, each with its own category, up to 600 seats in total. Allow sections on a floor or a balcony, and mark individual seats as accessible or blocked. Blocked seats can never be sold. Existing events and bookings must keep working unchanged.
- **Save a layout through one new function.** Keep today's rules: approved host only, own event only, version check, no change once a mapped category has booking history, and a published event goes back to draft for review. Keep the locking order, row security, fixed search path and narrow grants of the existing functions. Leave `assign_seating` in place.
- **Extend availability with optional fields** (section, level, accessible, blocked), so older clients still work. Replace the hard-coded `concert-hall-v1` value with a room type the host can choose, defaulting from the category.
- **Seating editor:** start from a template (small club, theatre with balcony, cinema, sports stand), then adjust sections, rows, seats, aisles and prices, with Map and 3D previews. Capacity comes from the layout.
- **The hall and map** gain sections and a balcony with correct sightlines. Accessible seats have an icon, a filter and a plain description. Best seats, waitlist allocation and check-in must all respect sections.
- **Tests:** extend the embedded database tests and `npm run test:postgres` for blocked seats, limits, two buyers racing for one seat in a multi-section hall, waitlist offers, and an upgrade from data created before this migration.

Do not apply the migration to any hosted project. Finish with a short note for the owner: what it changes, how to try it locally, and how to apply it after a backup.

**Done when:** a 400-seat hall with stalls and a balcony can be created, reviewed, booked and checked in against a local or embedded database, medium quality still aims for 60 fps at 600 seats, and all checks pass.

---

# Part 7: Final pass

**Goal:** find what the earlier parts missed. Act as a demanding reviewer who has not seen this code before.

1. Walk through every route as a visitor, customer, host and admin, at 360, 768, 1440 and 1920 px, in both themes, with and without reduced motion. Use local Supabase and the seed script if Docker is available, and `/lab` otherwise. Say which you used.
2. Write down every fault you see, worst first. Fix them all, or explain why one stays.
3. Add axe checks to the browser tests for the main pages and fix what they find. Check focus order, visible focus, labels, live regions and 200% zoom by hand.
4. Measure a production build: page weight, JavaScript per route, largest paint, layout shift, and frame times in the hall. three.js must not load on pages without a hall. Fix the worst two results.
5. Remove unused components, styles, packages and assets.
6. Update `README.md`, `docs/assets.md` and the screenshots. Write `docs/ui-overhaul/RESULT.md` with what changed, the evidence for each check, what is still unverified, and a five-minute faculty demo script. List the AI-assisted work plainly, because the SRS has an AI disclosure section to complete.

**Done when:** there are no serious axe findings, all checks pass, and `RESULT.md` separates what was tested from what was not.
