# TixWix: reviews by people who were there (SRS F24)

> **SRS F24:** "The system shall verify attendance before accepting one review per eligible attendee and support rating aggregation and moderation."
> **Acceptance:** "A checked-in attendee can review once; canceled or unused tickets cannot create verified reviews."

It comes after the reports (F18) because ticket transfer (F20) now records who really has a ticket. That is what makes a review honest: the person who was let in writes it, not the person who paid.

## How this is run

This plan is done in the same run as the reports (F18, `docs/host-reports/PLAN.md`), after them, on the same branch and in the same pull request. It does not use anything from F18, but both add to the menu, the lab, the stand-in and the demo world.

The phases below are the order of the work, not places to stop. Finish a phase, check its "Done when" list, commit, and go straight on to the next one. Where a phase says "the report", put the evidence for the rules into this feature's `RESULT.md` and everything else into your final report.

Applying the migration to the hosted project is the owner's step. The last phase writes the note for it.

---

# Shared brief

Keep this in mind for every phase. Read it again when your context was shortened.

## Goal

Somebody who thinks about buying a ticket can trust the stars, because each one comes from a person who was let in at the door.

The story to keep in mind: Nusrat bought two tickets and gave one to Arif. Both went. The next morning each of them finds "How was it?" under My tickets, gives stars and writes a sentence. Bela bought a ticket and stayed at home, so nobody asks Bela. A visitor who looks at the organizer's next event sees 4.5 stars from two people who were there. When somebody writes an insult, a reader reports it, and an administrator hides it with a reason that the author can read.

## Names, because one is taken

In this code "event review" already means something else: an administrator's decision about a listing (`public.event_reviews`, `EventReview`, `src/lib/event-review.ts`, `src/components/review-form.tsx`, "Review events" in the menu). Call the new thing a **rating** in the code and the database, and a **review** on screen. The person who writes is the **author**.

## The rules

The database enforces R1 to R9. Pages and the API only explain them.

- **R1. Only a visit counts.** A person can review an event if they have a valid ticket for it that was checked in at the door. Unused, refunded and canceled tickets do not count, nor does a session that was canceled.
- **R2. The visit belongs to whoever had the ticket.** For a ticket that was passed on, that is its holder and not the buyer. Someone who bought four used tickets and kept them has one review, not four.
- **R3. One review for each person and event,** however many tickets or sessions. Two requests in the same moment leave one review.
- **R4. When it is over.** Reviewing opens at the end of the session, or at its start when no end is set. It does not close.
- **R5. Stars from 1 to 5, and up to 1000 characters if they want.** It appears at once. The author can change it at any time. It is then marked "Edited", and it is still the same one review. A host cannot review their own event.
- **R6. What everybody can read:** the stars, the text, the author's display name, the month and "Edited". Never an email address, a ticket, a seat, a booking or the id of a person. The form says that the name is shown before anybody sends it.
- **R7. The average** counts every review that is not hidden, and is rounded to one decimal. An event shows its own, and the average of all events by the same organizer. The second also counts events that are not public now. Otherwise a host could take an old event back to a draft to lose its bad reviews.
- **R8. Moderation.** Everybody who is signed in can report somebody else's review, the host too. An administrator keeps it or hides it with a reason. A hidden review is in no list and in no average, and its author sees the reason. The author can improve a hidden one, but it stays hidden until an administrator shows it again. A host cannot hide anything.
- **R9. A decision is about what the administrator read.** If the author changed the review meanwhile, the decision is refused and the administrator reads it again. A version that was kept does not come back to the list, however often it is reported. Every decision is recorded with the words it was about.
- **R10. Any order of release is safe.** The new site works on a database without the migration and shows nothing about reviews there. Today's site works on a database with it.

If a rule turns out to be impossible or unsafe, do not change it quietly. Leave that part out, finish the rest, and say so at the top of your final report and in the pull request.

**Not in this feature:** answers by the host, pictures, "helpful" votes, stars on the cards in Explore or sorting by them, deleting a review, reminders by notice or email, and points for reviews (F23).

## The contract

Later phases rely on these names. If you have to change one, change it here too.

**Database functions:**

| Function                                                                         | For                 | Answers with                                                                         | Refuses with                                                          |
| -------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `event_ratings(p_event uuid, p_page integer)`                                    | everybody           | The averages and one page of reviews, newest first. 11 a page, so that 11 means "more". | `P0002` not a public event                                            |
| `my_visits(p_page integer)`                                                      | customers           | Events they have been to that are over, latest first, with their review. 26 a page.  | `42501`                                                               |
| `save_rating(p_event uuid, p_stars integer, p_body text)`                        | customers           | Their review as it is now. The same request again changes nothing.                   | `42501`, `22023`, `PT409` with a sentence to show                     |
| `report_rating(p_id uuid, p_reason text, p_note text)`                           | anybody signed in   | `{ reported: true }`, whatever others did. Reasons: `offensive`, `private`, `spam`, `other`. | `42501`, `22023`, `P0002` not there or hidden, `PT409` your own       |
| `rating_queue(p_list text, p_page integer)`                                      | administrators      | `waiting` or `hidden`, 26 a page                                                     | `42501`                                                               |
| `decide_rating(p_id uuid, p_version integer, p_action text, p_note text)`        | administrators      | The case as it is now. Actions: `keep`, `hide` (needs a note), `restore`.            | `42501`, `22023`, `P0002`, `PT409` it changed or was decided already  |

**JSON:**

```ts
type Average = { count: number; average: number | null };
type EventRatings = Average & {
  spread: [number, number, number, number, number]; // how many gave 1, 2, 3, 4, 5
  organizer: Average;
  reviews: {
    id: string;
    stars: number;
    body: string;
    name: string | null;
    created_at: string;
    edited: boolean;
  }[];
};
type OwnRating = {
  id: string;
  stars: number;
  body: string;
  created_at: string;
  updated_at: string;
  hidden_reason: string | null;
};
type Visit = {
  event_id: string;
  event_title: string; // as it was sold
  venue_name: string;
  starts_at: string;
  slug: string | null; // null when the event is not public now
  review: OwnRating | null;
};
type RatingCase = {
  id: string;
  version: number;
  stars: number;
  body: string;
  name: string | null;
  event_id: string;
  event_title: string;
  created_at: string;
  updated_at: string;
  hidden_reason: string | null;
  waiting: boolean;
  reports: { reason: string; note: string; created_at: string }[]; // since the last decision, without who sent them
  decisions: { action: string; note: string; stars: number; body: string; created_at: string }[]; // latest first
};
```

**API**, through the same controllers, checks and private caching as the rest:

| Request                                                                 | Answer                                                         |
| ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| `GET /api/events/:slug/reviews?page=1`                                  | `{ ratings, page, has_more }`, also signed out, 10 a page      |
| `GET /api/me/reviews?page=1`                                            | `{ visits, page, has_more }`, 25 a page                        |
| `POST /api/me/reviews` with `{ event_id, stars, body }`                 | `{ review }`                                                   |
| `POST /api/reviews/:id/report` with `{ reason, note }`                  | `{ reported: true }`                                           |
| `GET /api/admin/reviews?list=waiting&page=1`                            | `{ cases, page, has_more }`                                    |
| `POST /api/admin/reviews/:id` with `{ version, action, note }`          | `{ case }`                                                     |

**Pages:** `/dashboard/reviews` ("My reviews") for customers, `/admin/reviews` ("Reported reviews") for administrators, and a section "Reviews" on the event's page.

**Words on screen.** Use the same few everywhere: "How was it?", "Write a review", "Edit your review", "Send review", "Report", "Keep", "Hide", "Show again", "From people who were there". Never "rating" or "moderate" on a page.

## What has been tried already

On 25 December 2026 the database part was tried in a scratch copy of `main` at `681bfac`. `trial-migration.sql` is that draft. On embedded PostgreSQL it passed new checks for unused, refunded and passed on tickets, a session that is not over, a second review, the averages, reporting, a change while an administrator reads, hiding, a change of a hidden review, showing it again, strangers, and an event that is not public. All 59 embedded and 52 native database tests that existed passed with it, and the site's 25 flow tests passed too. One of them, an accessibility check, first failed in the full run on a busy computer and passed when it was repeated. (Both drafts, F18 and F24, were applied together for this.) Two people acting in the same moment were **not** tried. Nothing from Phase 2 on has been built, and nothing has run on a hosted Supabase project.

## Facts that matter in every phase

- The hosted project is shared, and may not have the newest migrations. This one needs `20261224090000_ticket_transfers.sql` before it, because of `tickets.holder_id`.
- A ticket that was used cannot be refunded or passed on afterwards (`refund_options`, `transfer_refusal`), so a visit does not go away again.
- A host who edits a published event takes it off the site until it is approved again. Its reviews are then not public either, and come back with it.
- The browser tests find controls by accessible name, and several already look for "Review …". Read `tests/lab`, `tests/e2e`, `tests/e2e-live` and `tests/flow` before you name or rename one.
- An Android app will use the same API later. No rule may live only in a page.

## Working rules

- Read `AGENTS.md` and `CLAUDE.md` first and follow them. Where this plan and the code disagree about a name, the code is right. Where they disagree about behaviour, the rules above are right.
- Never touch the shared Supabase project: no migrations, seeds, resets or writes. Never print or commit `.env.local`.
- Commit in small steps on the current branch. Push only at the very end, after both features are finished. Never merge or deploy.
- Add no package. Everything this needs is installed.
- What people write is only ever shown as text. Never put it into HTML, a log, an address or an error message.
- Say plainly in your report what ran on mocked answers, on the embedded database, on native PostgreSQL, or not at all. A skipped test is not a pass.

## Checks

At `681bfac`, before the reports (F18), `docs/ticket-transfer/RESULT.md` recorded: `npm test` 436 pass, `npm run test:postgres` 52, `npm run test:flow` 25, `npm run test:flow:older` 1, `npm run test:lab` 682 and 10 skipped, `npm run test:e2e` 61 and 1 skipped, `npm run test:preview` 5. On a computer without Supabase settings, one `test:e2e` test about the calendar link answers 500 and not 503. That fault is older than this work: leave it alone and list it. The numbers in `docs/host-reports/RESULT.md` are the newer ones.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` in every phase, and the other suites that the phase names. Run the slow suites at the end of a phase, not after every change. While you fix something, run only the tests that failed, and run the whole suite once at the end. Do not weaken or skip a test to make it pass. An older test may change only where this feature changes what it describes, and your report lists each one.

---

# Phase 1: The rules, kept by the database

**Goal:** R1 to R9 hold in PostgreSQL, even when two people act in the same moment. No page or API changes yet.

Read before you design: `supabase/migrations/20261203110620_checkout_admission.sql` (check-ins), `20261204044758_post_purchase.sql` (`require_customer`, `require_admin`, moved sessions) and `20261224090000_ticket_transfers.sql` (`holder_id`, and how it closes its functions). Always build on the newest version of a function.

**Build**

1. **The tests come first.** Write them from the rules, before you open the draft, so that they check it instead of repeating it.
   - `tests/database/ratings.test.ts`, on the embedded database, with at least: a used, an unused, a refunded and a passed on ticket; a buyer with several used tickets; a person who went to two sessions; a session that is running, over, moved after the visit, and canceled; a session without an end; 0, 6 and no stars, 1000 and 1001 characters, only spaces, and Bangla; a second request with and without a change; the averages with none, one and a hidden review; an organizer whose old event went back to a draft; reporting twice, one's own, a hidden one and one that was kept; a change between reading and deciding; a hidden review that is changed; the record of the decisions; no access for the wrong role, `anon`, `service_role` and direct reads; and no person, address, ticket or booking in what is public.
   - `tests/native/ratings.mjs`, called from `tests/native/reservations.mjs` like the files beside it: the same person saving twice at once, saving against hiding, and two administrators deciding, each in both orders.
2. **The migration,** `supabase/migrations/20261227090000_attendee_ratings.sql`. If a newer file exists by then, use a later timestamp. Start from `docs/attendee-reviews/trial-migration.sql`. Review that draft line by line as if a stranger had written it, because you own the result. If the file is missing, write the migration from the rules and the contract.
3. **Delete the draft** when the migration is done.

**Facts that will catch you out**

- A session with bookings cannot simply be moved into the past: `guard_inventory_edit` refuses. The helper `begin` in `tests/database/transfers.test.ts` shows how a test does it.
- `Promise.all` alone proves little about a race. `tests/native/transfers.mjs` holds a lock with a third connection, waits until `pg_stat_activity` shows the first side waiting, starts the second, and lets go. Here the lock is on the row in `private.ratings`. For the first save there is no row yet, so think about what the two wait for.
- `insert … on conflict do update … where` returns no row when nothing changed. Read the review again then.
- Compare the version while you hold the row's lock, not before.
- The answer "you were not there" must be the same for an event that does not exist, or the function tells strangers which drafts exist.
- `length()` counts characters, and JavaScript counts some emoji as two. Decide where the limit holds and test one text at the edge.
- A new function can be called by everybody until you revoke it. Only `event_ratings` is for `anon`.

**Done when**

- All new tests pass in `npm test` and `npm run test:postgres`, each race in both orders.
- Every database test that existed still passes, with no expectation changed.
- `npm run test:flow` passes: today's site works unchanged on the new database (one half of R10).
- The report lists R1 to R9 with the test that proves each one, and everything you changed in the draft and why.

---

# Phase 2: The server and the API

**Goal:** everything in this feature can be done over the API, on a database with or without the migration. No new screens yet.

**Build**

- **Types and pure rules** in `src/lib/ratings.ts`, without zod: the types above, the average in words ("4.5 out of 5 from 12 people"), and the names of the reasons. The zod schemas go into `src/lib/rating-schemas.ts`. Add the functions to `src/lib/domain.ts`.
- **The layers.** `src/repositories/ratings.ts`, `src/services/ratings.ts`, `src/controllers/ratings.ts` and the route files. Follow `src/controllers/transfers.ts` down to the repository. The public request reads with the visitor's key as `publicEvents` in `src/services/events.ts` does, and finds the event by its slug.
- **Without the migration** a missing function answers `PGRST202`. Public reviews are then `null` and the request is a 404. My visits and the queue are empty. Writing gives 503 with "Reviews are not ready on this site yet." and the code `REVIEWS_UNAVAILABLE`.
- **Time passes in tests.** The stand-in's events are in 2099, so nobody can review them. Give `tests/support/stand-in.mjs` one more path beside `/stand-in/seed` that ends the sessions of one event, and a helper for it in `tests/flow/api.ts`.
- **Tests:** unit tests for the pure rules, the controllers and the missing migration; and `tests/flow/reviews.spec.ts`, where a buyer, a holder and somebody who stayed at home do it all over the API: buy, pass on, check in, end the event, review, change it, report, hide and show again. Add the new requests to `tests/flow/older-database.spec.ts` and to `tests/flow/fourth-person.spec.ts`.
- **`docs/api.md`:** a section with the six requests, their answers and errors.

**Facts that will catch you out**

- `checkoutResult` turns every code it does not know into 503, also `PGRST202`. Handle that one first, as `src/repositories/transfers.ts` does.
- `/api/events/[slug]` already exists, with `calendar` beside it. Next.js allows only one name for a dynamic part at the same place, so use `[slug]`.
- `mutationGuard` protects every request that changes something. The public reading needs no session, but must not leak one into a shared cache.
- An answer from the database can hold a number like 4.0, which JavaScript prints as "4". Format it in one place.

**Done when**

- The flow test passes, and the unit tests cover every status in the contract.
- `npm run test:flow:older` passes, and all pages open there as before (the other half of R10).
- A test shows that no public answer contains an email address, a person's id, a ticket or a booking.

---

# Phase 3: Writing a review, and reading them

**Goal:** a review in under a minute on a phone, and stars that a visitor believes.

**Build**

- **"How was it?"** on My tickets, between Upcoming and Past, for at most three events that they went to and have not reviewed, latest first, each with "Write a review". It is not there when there is none.
- **My reviews,** `src/app/dashboard/reviews/page.tsx` with `src/components/screens/my-reviews-view.tsx`: first the events that wait for a review, then the ones they wrote with "Edit your review". A hidden one says that an administrator hid it and why, and that it stays hidden after a change until they show it again. Add the page to the customer's links in `src/lib/navigation.ts`, after My tickets.
- **The form,** `src/components/rate-event.tsx`, in the dialog from `src/components/ui/dialog.tsx`: which event, five stars, a text field that says it is optional and counts down near its end, and before the button: "Everybody can read this, with your name: Nusrat Jahan". Without a display name it says "A TixWix customer". After sending, the same dialog thanks them and links to the event's page when it is public.
- **The stars** are a group of five radio buttons with the names "1 star" to "5 stars", so that arrow keys, touch and screen readers work without anything special. Each is at least 44 px, and the chosen value is also there in words.
- **On the event's page,** `src/components/screens/event-view.tsx`, a section "Reviews" below the place where tickets are sold: the average with its number of people, how many gave each number of stars, "From people who were there", and ten reviews with links to more pages. An event that has none shows only the organizer's average, if there is one. If there is neither, there is no section. Beside "Organized by", one short line shows the organizer's average and leads to the section.
- **Lab screens:** the section with many, one, none and only the organizer's; My reviews with waiting, written and hidden ones, and empty; the form when empty, chosen, wrong, sending, refused and sent; My tickets with "How was it?". Extend `src/app/lab/work-answers.ts` for the requests and `lab-frame.tsx` for the addresses.
- **Tests:** `tests/lab/reviews.spec.ts` for the screens, and `tests/flow/reviews.spec.ts` now writes and changes one in the page.

**Facts that will catch you out**

- A bare `<input>` is not allowed here: a radio button is `Checkbox` from `src/components/ui/checkbox.tsx`. Look at what it can do before you extend it.
- The event's page must open even when the reviews cannot be read. Catch that and leave the section out.
- The event's page must not wait for the reviews before it shows the seats, and must work without JavaScript. Never add a `loading.tsx` above it.
- An administrator sees the event's page as a preview (`preview`). There is no section there.
- A field in a form that only JavaScript sends must not end up in the address when somebody is faster than the script. See the note in `CLAUDE.md`.
- When the last event under "How was it?" was reviewed, its card disappears. Move the focus to what replaced it.
- Set `lang={textLang(text)}` on the text and the name, keep line breaks, and let a word of 1000 letters break.
- Do not fake structured data for search engines. If you add an average to it, use the event's own numbers only.

**Done when**

- It works by keyboard alone, and by touch at 390 px, and the tests prove both. The event's page shows its reviews with JavaScript off.
- Screenshots of every new state exist in both themes from `npm run lab:shots`, you have looked at them, and nothing scrolls sideways at 360 px.
- An event without reviews looks exactly as it does today.
- `npm run test:lab`, `test:e2e` and `test:flow` pass.

---

# Phase 4: Reporting and moderation

**Goal:** a bad review is gone within minutes, and nobody can use moderation to make an event look better.

**Build**

- **"Report"** on each review on the event's page, quiet and named for a screen reader with the author. It opens a dialog with the four reasons and a note, and then says only "Thank you. An administrator will read it." Somebody who is signed out is led through sign-in and back to the event. It is not there on one's own review: `my_visits` says which one that is, but only a signed-in page may ask.
- **Reported reviews,** `src/app/admin/reviews/page.tsx` with `src/components/screens/admin-reviews-view.tsx`: two lists, "Waiting" and "Hidden". Each case shows the event, the stars, the text, why it was reported, whether it was changed since the last decision, and what was decided before, with the words from then. The actions are "Keep", "Hide" with a reason that the author will read, and "Show again". Follow `src/components/screens/refund-review-view.tsx`. Add the page to the administrator's links in `src/lib/navigation.ts`.
- **When the review changed meanwhile,** the page says so, shows the new text and asks again. The reason that was typed is kept.
- **Lab screens:** the report dialog in each state, both lists with cases of each kind, both empty, and a case that changed.
- **Tests:** `tests/lab/reviews.spec.ts`, `tests/flow/reviews.spec.ts` with a browser for the author, a reader and the administrator, and both new pages in `tests/flow/accessibility.spec.ts`.

**Facts that will catch you out**

- The event's page is the same for everybody and may be shared. What depends on the person has to come after it, in the browser, and the page is right without it.
- A decision that comes too late is 409 here, other than an offer in F20, which is 200 with another state.
- The menu already has "Review events" and "Review applications". The unit test for navigation lists every link.
- A host who is also an administrator can hide a review of their own event. Say this in the limits in Phase 5, or refuse it in the database if you find a clean way.

**Done when**

- The whole story runs in one flow test: written, reported, hidden, gone from the page and the average, reason read by its author, improved, shown again, counted again.
- A host, a customer and somebody who is signed out get nothing from the administrator's page and requests, in a test.
- `npm run test:lab`, `test:e2e` and `test:flow` pass, with screenshots of the new states that you have looked at.

---

# Phase 5: The final check

**Goal:** the whole feature stands up to a stranger, and the team can show it to the faculty.

**Do**

1. **Review the whole diff** against `main` as somebody who wants to find faults: every rule, every state and every sentence on screen. Fix what you find, with a test for each.
2. **Try to break it.** As somebody who was not there, as the buyer whose friend went, as the host and as a second administrator: write, change, report, hide and read over the page, the API and direct database calls. Send scripts, very long words, only emoji and right-to-left text as a review.
3. **The demo world,** `scripts/demo-world.mjs`: one event that is over, by the same organizer as an event that is still on sale, with a few people let in, some reviews, one person who can still write one, one reported and one hidden. Use the stand-in's path from Phase 2 to end it, and say so in a comment. Visit the new pages in `scripts/demo-site.mjs`.
4. **`docs/attendee-reviews/OWNER-NOTE.md`,** like `docs/ticket-transfer/OWNER-NOTE.md`: what it changes, what is public about a customer from now on, how to try it, how to apply it step by step with a backup and a query that shows what is applied, how to check it, and that the order of site and migration does not matter.
5. **`docs/attendee-reviews/RESULT.md`,** like the one for F20: what was built, a table with the evidence for each rule, every check with its result, what was not tested, known limits, a faculty demo of four minutes that needs only `npm run demo:local`, and the text for the SRS. The rows for section 9 of the SRS (AI tool usage) go into your final report and not into this file.
6. **Update** `AGENTS.md` (F24 works only where the migration is applied), `CLAUDE.md` (at most four lines that somebody will need later, one of them about the two meanings of "review"), `README.md` and `docs/api.md`.

**Done when**

- All suites pass, and `RESULT.md` has the numbers. What did not run is listed as not run.
- A script has walked through the demo at 390 px and 1440 px with separate browsers for each person.
- Everything is committed, and all suites passed once more with both features together.
