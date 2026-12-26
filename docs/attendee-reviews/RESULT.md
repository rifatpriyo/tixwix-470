# Reviews by people who were there (F24): result

Five phases were planned in [PLAN.md](PLAN.md). All five are done. This file records what was built, how it was checked, and what nobody has checked yet. The work was done on 25 and 26 December 2026, on the branch `host-reports-and-reviews`, after the [reports for hosts](../host-reports/RESULT.md).

**The most important limit:** none of this has run against a real Supabase project. It ran on the same migrations in local databases. [The owner's note](OWNER-NOTE.md) says how to apply the migration and check it.

## What was built

| Who           | What they can do now                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visitor       | Read on an event's page what people who were there say, how many gave each number of stars, and the average of all events by the same organizer. It works without JavaScript.                                         |
| Customer      | Find "How was it?" under My tickets once an event is over and their ticket was used, give 1 to 5 stars and write a text if they like. Change it at any time under My reviews. Read there why an administrator hid it. |
| Any account   | Report somebody else's review with one of four reasons and a note.                                                                                                                                                    |
| Administrator | Read under Reported reviews what waits, why it was reported and what was decided before, with the words from then. Keep it, hide it with a reason, or show it again.                                                  |
| Host          | Read reviews and report them like everybody else. A host cannot hide one, and cannot write one about their own event.                                                                                                 |
| An app        | Do all of it over six requests: see [the API](../api.md#reviews-by-people-who-were-there).                                                                                                                            |

The rules are kept by the database, in `supabase/migrations/20261227090000_attendee_ratings.sql`. In the code a review is a "rating", because `event_reviews` already means an administrator's decision about a listing.

## Evidence for each rule

"Embedded" is PostgreSQL inside the test (`tests/database/ratings.test.ts`). "Native" is a real local PostgreSQL server with several connections (`tests/native/ratings.mjs`). "App" is the real site in a browser on the embedded database (`tests/flow/reviews.spec.ts` where no other file is named).

| Rule                                | Embedded                                                                                                                                                     | Native                                                                          | App                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| R1 Only a visit counts              | "wants a ticket that was used", "does not count a refunded ticket", "keeps a canceled session out"                                                           |                                                                                 | "people who were there review an event": somebody who stayed at home is refused               |
| R2 It belongs to who had the ticket | "belongs to the holder of a ticket and not to who paid", "counts both when a buyer went with a friend"                                                       |                                                                                 | the same test: buyer and holder each write one                                                |
| R3 One for each person and event    | "gives one review for four used tickets, and for two sessions"                                                                                               | "the first one sent twice at once", both orders                                 |                                                                                               |
| R4 When it is over                  | "opens at the end of the session", "opens at the start when nobody set an end", "waits for a session that was moved"                                         |                                                                                 | the same test: refused before the event is ended                                              |
| R5 Stars, text and changes          | "takes 1 to 5 stars", "takes up to 1000 characters, and none", "changes nothing when it is sent again", "is not for the host's own event"                    |                                                                                 | "reviews an event by touch, and changes it later"                                             |
| R6 What everybody can read          | "gives away nothing about the people"                                                                                                                        |                                                                                 | no address, id, ticket or booking in a public answer; the exact day is not there either       |
| R7 The average                      | "counts the stars", "counts an organizer's old event also when it is not public"                                                                             |                                                                                 | the average changes with every step of the story                                              |
| R8 Reports and hiding               | "hides with a reason that the author reads, and shows it again", "is for everybody who is signed in, the host too, but not for one's own", "refused by role" | "a report against hiding", both orders                                          | "a review is written, reported, hidden, improved and shown again"; `fourth-person.spec.ts`    |
| R9 About what was read              | "is about the words that the administrator read", "does not bring back a version that was kept", "records every decision with the words it was about"        | "a change against hiding and keeping", "two administrators decide", both orders | the reason that was typed is kept: `tests/lab/reviews.spec.ts`, on invented answers           |
| R10 Any order of release            | every older database test passes with the migration                                                                                                          |                                                                                 | New site, older database: `npm run test:flow:older`. Site of `main`, new database: see below. |

**The second half of the last rule.** The code of `main` at `681bfac` was unpacked into a folder of its own and got the two new migrations, and nothing else. Its own 25 flow tests passed.

## What was changed in the draft of the migration

The draft came with the plan. The tests were written first, from the rules, and then the draft was reviewed line by line. It is deleted now. Changed were:

1. **A visit is found by two lists,** the tickets somebody holds and the ones they bought and kept, instead of one condition over all tickets. Each list can use an index.
2. **The host of an event reads "You cannot review your own event."** The draft gave a sentence about being let in at the door.
3. **Of the day, only the month is public.** The draft sent the exact time, and a host could have told from it who wrote.
4. **An administrator is refused who hosts the event or wrote the review.** The plan allowed a limit in the documents or a refusal in the database.
5. **A second decision about the same words is refused,** also when it is the same one. A hidden review that its author changed can be hidden again with a new reason, and a hidden one cannot be "kept".

## Checks

All of these ran on 26 December 2026 on this branch, with both features together, one after another, on Windows with Node 22.24.0, after the last change to the code.

| Command                             | What it ran on                                                                               | Result                                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run lint`, `npm run typecheck` | The code                                                                                     | pass                                                                                            |
| `npm test`                          | Unit tests with mocked answers, and the database rules on embedded PostgreSQL                | 525 pass                                                                                        |
| `npm run test:postgres`             | A native PostgreSQL server; Auth and Storage are scaffolding                                 | 58 pass                                                                                         |
| `npm run test:flow`                 | The real app in development mode, on the stand-in                                            | 34 pass                                                                                         |
| `npm run test:flow:older`           | The same on a database without `20261224090000_ticket_transfers.sql` and everything after it | 1 pass                                                                                          |
| `npm run test:lab`                  | Lab screens with invented data; no server work, no database                                  | 866 pass, 11 skipped, 9 failed in the full run; those 9 then passed 36 of 36 repeats: see below |
| `npm run test:e2e`                  | The production build, signed out, without Supabase settings                                  | 59 pass, 1 skipped, **2 fail**: see below                                                       |
| `npm run test:e2e`                  | The same, reading from the stand-in and not from Supabase                                    | 61 pass, 1 skipped                                                                              |
| `npm run test:preview`              | The 3D view alone                                                                            | 5 pass                                                                                          |
| `npm run build`                     | The production build                                                                         | pass                                                                                            |
| `npm run test:integration`          | Real Supabase                                                                                | **not run**                                                                                     |

The full lab run took 37 minutes, and nine older tests failed in it. Eight ran out of their 30 seconds, and one counted a drawing of the 3D hall too many. Repeated on a fresh server, two times on each screen size, all of them passed, most in a few seconds. The likely cause is a computer that had slowed down. A full lab run of F18 alone had passed before (739 pass, 11 skipped).

The two that fail are one test, on two screen sizes: the calendar link of an unknown event answers 500 and not 503 when no Supabase address is set. That is older than this work, fails on `main` in the same way and was left alone.

The demo below was also walked through on `npm run demo:local` by a script with six separate browsers, at 1440 px in the dark theme and at 390 px in the light one, and the pictures were looked at. Nothing scrolled sideways and no page reported an error. Every new state is in the design lab. It was photographed at 1440, 390 and 360 px in both themes, and looked at.

**How fast it is.** On native PostgreSQL, with 20,000 reviews of one organizer's events, a page of reviews with both averages took 12 to 24 milliseconds. The list of 4,000 reported reviews took 37 to 48, and My reviews of somebody with 40,000 used tickets about 200.

## Faults found in the final pass

1. **The demo asked "How was it?" about an event that My tickets still had under Upcoming.** The evening had ended a minute before. It ends a day earlier now.
2. **An older test failed because of the new ones.** All flow tests share one queue of notices, and the helper that delivers them took only the oldest 50. It now goes on until none is left.
3. **A test pressed a button before the page answered.** The helper that waits for this asks React more exactly now.

Two new tests try to get at reviews as somebody with no part in them: over the pages, the API and the database, as a stranger, the host, another customer and somebody who is signed out. They got nothing. A script, tags, a word of 900 letters, emoji and Arabic text are shown as text and stay inside the page.

Found on the way, in older code, and not fixed: the sign-in form can put the **email address and password** into the page's address, when somebody presses the button before the page's script has loaded. It is on `main` too, and needs a change of its own soon.

## Not tested

- **The hosted Supabase project,** with its own accounts and its real number of rows.
- **Real phones.** Touch was tried in an emulated phone browser.
- **Safari, Firefox and screen readers.** Everything ran in Chromium. axe finds no fault on the new pages, but it does not replace a person with a screen reader.

## Known limits

- **An administrator cannot decide about their own event or review.** A site whose only administrator also hosts events needs a second one.
- Nobody gets a notice about a report, a hidden review or a decision. The author finds the reason under My reviews.
- A version that was kept cannot be reported back into the list, on purpose. If the administrator was wrong, only a change by the author brings it back.
- Somebody can report again, and the newer report takes the place of the older one.
- A review cannot be deleted by its author, only changed. The plan leaves this out.
- The page waits a quarter of a second for the reviews. When the database is slower they appear a moment later, and a visitor without JavaScript gets a link to them.
- The organizer's average is from **reviews** and not people, because somebody can have been at two of the events.
- "My reviews" and "Reported reviews" are in the menu before the migration is applied too. They then say that reviews are not ready.
- What somebody typed is kept while the page is open, but not after it is closed.

## Four-minute faculty demo

It needs only `npm run demo:local`: no Supabase, no keys, no internet. A script rehearsed it on 26 December 2026 by pressing these buttons.

**Before the class**

1. Check that `node -v` says 22.18 or newer in version 22, or 24. Stop any development server.
2. Run `npm run demo:local` and wait for "TixWix is ready". Leave the terminal open: it shows the password, which is the same for every account, and the address of the evening with reviews.
3. Sign in to four separate browser windows: `customer@demo.test` (Nusrat), `guest@demo.test` (Arif), `admin@demo.test` and `visitor@demo.test` (Tanvir). Private windows and different browsers will do. Keep one more window signed out.

**0:00 What a visitor sees (30 s)**

1. In the signed-out window, open **Two Storeys High**, a play that is still on sale. Beside the organizer it says "3.7 out of 5 from 3 reviews". Press it.
2. Nobody has reviewed the play yet, so the page says that these stars are from the organizer's other events.

**0:30 Nusrat was there (60 s)**

1. Open My tickets. Under "How was it?" is **Courtyard Unplugged**. Nusrat bought two tickets for it and gave one to Arif, who has already written: in Bangla, on the event's page.
2. Press "Write a review", choose five stars and write a sentence. Point at "Everybody can read this, with your name", and press "Send review".
3. Press "See the event’s reviews". The average is 4.0 from 4 people now. Say that Bela bought a ticket too and stayed at home, so nobody asks Bela.

**1:30 Somebody wrote an insult (45 s)**

1. In Arif's window, open the same event. Tanvir calls the man at the gate an idiot. Press "Report" there, choose "It is insulting or hateful" and press "Send report".
2. The answer says only that an administrator will read it, and not what others did.

**2:15 The administrator (45 s)**

1. Open "Reported reviews". The host had reported it too, so it says "Reported 2 times". The host cannot do more than that.
2. Write a reason, "Please write about the evening and not about a person.", and press "Hide".
3. Reload the signed-out window: the review is gone, and the average is 4.7 from 3 people.

**3:00 Tanvir improves it (45 s)**

1. In Tanvir's window, open My reviews. The reason is there. Press "Edit your review", write something better and send it. It says that it stays hidden for now.
2. Reload "Reported reviews". The new words are there, and the old ones under "Decided before". Press "Show again".
3. Reload the signed-out window: the review is back, marked "Edited", and it counts again.

**3:45 What is not finished (15 s)**

The migration has been on the hosted project since 26 December 2026. Nobody is told by email or notice.

Press Ctrl+C in the terminal at the end. To repeat the demo, start it again: everything is new.

## For the SRS

**F24, verified reviews.** A person whose ticket was checked in at the door can review the event once it is over, once for each event, with 1 to 5 stars and an optional text of up to 1000 characters. For a ticket that was given to somebody else, this is the person who holds it. The author can change the review at any time. The event's page shows the reviews with the author's display name and the month, their average, and the average of all events by the same organizer. Everybody with an account can report a review of somebody else. An administrator keeps it, or hides it with a reason that the author can read. A hidden review is in no list and in no average until an administrator shows it again.

**Acceptance criterion.** Given a person whose valid ticket was checked in and an event that is over, when they send a review, then it appears on the event's page and counts in the average, and a second one changes the first instead of adding one. Given a ticket that was canceled, refunded or never used, no review is accepted. Given a review that an administrator has hidden, it is not shown and not counted. This is checked by `tests/database/ratings.test.ts` and `tests/flow/reviews.spec.ts`.

**Status.** Complete in the code. It works only where the project owner has applied `20261227090000_attendee_ratings.sql`.
