# Division 1 JSON API

**Applies to TixWix version 0.1** (`0.1.0` in package metadata).

All routes execute in the Node.js runtime. Private responses use `Cache-Control: private, no-store`. Requests and responses are JSON except for email callbacks, which redirect.

For browser mutations send `Content-Type: application/json` and same-origin requests; cookies are managed by the server. The allowed origin is `APP_URL`. Without it, on Vercel, it is the project's own address (`VERCEL_PROJECT_PRODUCTION_URL`) in production and `https://VERCEL_URL` in a preview (`appOrigin` in `src/lib/config.ts`). The published site sets `APP_URL` to `https://tixwix-470.vercel.app`. For a future native client, authenticate and refresh tokens with Supabase Auth, then send `Authorization: Bearer ACCESS_TOKEN` to the business APIs. Native clients must store tokens securely. Browser login/register routes return session cookies, not access/refresh token JSON.

| Method | Path                                                 | Access                 | Request / response                                                                                                                           |
| ------ | ---------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/auth/register`                                 | Visitor, same origin   | `{display_name,email,password}` → 201, `authenticated` plus `redirect` or `confirm` (a code was sent); an address that has an account is 409 |
| POST   | `/api/auth/login`                                    | Visitor, same origin   | `{email,password}` → `authenticated`, `redirect` and session cookies                                                                         |
| POST   | `/api/auth/confirm`                                  | Visitor, same origin   | `{email,code}` → `authenticated`, `redirect` and session cookies; a wrong or old code is 400                                                 |
| POST   | `/api/auth/code`                                     | Visitor, same origin   | `{email}` → sends a new code; the same `message` for every address                                                                           |
| POST   | `/api/auth/password-code`                            | Visitor, same origin   | `{email}` → sends a code for a new password; the same `message` for every address                                                            |
| POST   | `/api/auth/password`                                 | Visitor, same origin   | `{email,code,password}` → saves the new password and signs in; a wrong or old code is 400                                                    |
| POST   | `/api/auth/logout`                                   | Same-origin browser    | `{}` → clears current session cookies and returns `redirect`                                                                                 |
| GET    | `/auth/callback?code=...`                            | PKCE callback          | Exchanges code; redirects to dashboard or a safe login error                                                                                 |
| GET    | `/auth/confirm?token_hash=...&type=email`            | Signup email callback  | Verifies token hash; redirects to dashboard or safe login error                                                                              |
| GET    | `/api/me`                                            | Authenticated          | `{user:{id,email,roles},profile}`                                                                                                            |
| PATCH  | `/api/me`                                            | Authenticated owner    | `{display_name}` → `{profile}`; protected fields are rejected                                                                                |
| GET    | `/api/host-applications`                             | Authenticated          | Own `{application,applications,reviews}`; current application is null before first submission                                                |
| POST   | `/api/host-applications`                             | Authenticated non-host | `{organizer_name,contact_email,contact_phone,description}` → 201 `{application}`                                                             |
| GET    | `/api/host`                                          | Approved host          | `{host}` with the caller's approved organizer information                                                                                    |
| GET    | `/api/admin/host-applications?status=pending&page=1` | Administrator          | `{applications,total,page,pageSize}`; status: pending, approved, rejected or all; 20 rows/page                                               |
| GET    | `/api/admin/host-applications/:id`                   | Administrator          | Selected `{application,applications,reviews}` including the applicant's previous submissions                                                 |
| POST   | `/api/admin/host-applications/:id/review`            | Administrator          | `{decision:"approved"\|"rejected",feedback?:string}` → `{application}`                                                                       |

Application fields are trimmed on the server. Organizer name is 2–120 characters, contact email at most 254 characters, phone 7–15 digits with optional leading plus/spaces/parentheses/hyphens (maximum 25 characters), and description 30–2,000 characters. Rejection requires nonblank feedback of at most 2,000 characters. Passwords have a local minimum of 8 characters and maximum of 128; stricter Supabase settings are also honored. Unknown fields are rejected.

The customer application endpoint never accepts an applicant ID. The server derives ownership from a validated session, and the submission RPC derives it again from `auth.uid()`. Editing a rejected application means submitting corrected details to the same POST endpoint; the database creates a new pending row and preserves the old submission.

Errors use `{error:string,code?:string,fields?:Record<string,string[]>}`. Common statuses: 400 malformed request/auth error; 401 missing/invalid identity; 403 insufficient role or invalid origin; 404 unknown application; 409 pending/already-reviewed conflict; 413 oversized body; 415 unsupported content type; 422 invalid fields; 429 auth provider rate limit; 503 missing setup/unavailable account service. No upstream secret or stack trace is returned.

Repeated approval or rejection with the same decision is idempotent; the original feedback remains authoritative. A different decision on an already reviewed row returns 409. The UI disables duplicate submits, but the transaction and unique indexes remain the final safeguards.

# Division 2 extension

Event creation, moderation, private poster and public discovery endpoints are documented in [Division 2 API](division-2-api.md). The account and host-application contract in this document remains supported.

# Giving a ticket to somebody else

Somebody who has a ticket can offer it to an email address. When the person with that address accepts, the ticket is theirs, its code is replaced and the old code stops working. These requests need a signed-in customer. They need `supabase/migrations/20261224090000_ticket_transfers.sql`; without it they answer as described below.

| Method | Path                        | Request / response                                                                                          |
| ------ | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| POST   | `/api/tickets/:id/transfer` | `{email}` → 201 `{transfer}`. The same address again gives the same open offer.                             |
| GET    | `/api/transfers?page=1`     | `{offers,tickets,page,has_more}`: open offers to the caller, and tickets they were given; 25 tickets a page |
| GET    | `/api/transfers/:id`        | `{transfer}`, for the sender and the recipient only                                                         |
| POST   | `/api/transfers/:id`        | `{action:"accept"\|"decline"\|"cancel"}` → `{transfer}` as it is now                                        |

A `transfer`:

| Field                                                                                                             | Meaning                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `id`, `role`                                                                                                      | `role` is `sender` or `recipient`: which of the two the caller is                                                            |
| `state`                                                                                                           | `pending`, `accepted`, `declined`, `canceled` (taken back), `expired`, or `closed` (the ticket could no longer change hands) |
| `created_at`, `expires_at`, `decided_at`                                                                          | An offer waits 48 hours, and never past the start of the session. `decided_at` is null while it waits.                       |
| `to_email`, `from_name`                                                                                           | The address the sender typed, and the sender's display name or null                                                          |
| `ticket_id`                                                                                                       | Only for the person who has the ticket now, otherwise null                                                                   |
| `event_id`, `event_title`, `venue_name`, `starts_at`, `label`, `category_name`, `is_numbered`, `admission_number` | Which ticket it is                                                                                                           |

**Look at `state`, not only at the status.** An answer that comes twice or too late is not an error: it is a 200 with the offer as it is now, and nothing changes. `accept` and `decline` are for the recipient, `cancel` is for the sender.

`tickets` in the list have the same fields as those of `/api/reservations/:id/tickets`, but `booking_id` is null. There is never a price, a payment, a promo code or the sender's address. `GET /api/tickets/:id/download` works for whoever has the ticket now.

A ticket also has `transfer`: `refusal` (why it cannot be sent now, as a sentence, or null), `offer` (the open one: `id`, `to_email`, `expires_at`), `passed_to` (the address the caller typed, once it was accepted) and `received_from` (a display name). The buyer of a ticket that was passed on sees the status `passed_on` and an empty `code`. The whole field is missing on a database without the migration: hide the feature there.

| Status | When                                                                                                                                                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 401    | Nobody is signed in                                                                                                                                                                                                                                     |
| 403    | Not a customer, a request from another site, or an answer that belongs to the other side                                                                                                                                                                |
| 404    | Not the caller's ticket or offer, or no such one. The two are not told apart. An offer opens only for an account that has confirmed the address.                                                                                                        |
| 409    | The ticket cannot be offered now. `error` is a sentence to show: it was used, is being refunded, was canceled, is on hold, its session has started, it waits for another answer, it is the caller's own address, or it was offered five times in a day. |
| 422    | An address that is not one (`fields.email`), an unknown `action`, or an id that is not a UUID                                                                                                                                                           |
| 503    | On a database without the migration, both POST requests answer "Tickets cannot be sent on this site yet." with the code `TRANSFERS_UNAVAILABLE`. The list is empty there, and every offer is a 404.                                                     |

The answer to an offer is the same whether or not the address has an account. Somebody with an account gets a notice, which may also go out by email. Somebody without one gets nothing, so the sender has to tell the recipient.

At the door, `POST /api/admission/check-in` answers `{result:{status:"invalid",reason:"transferred"}}` for a code that was replaced when its ticket was passed on. In `GET /api/host/events/:id/operations` each session also has `passed_on`: how many of its unused tickets somebody other than the buyer has.

# Reports for hosts

What was sold, what was paid, what went back and who came, for the caller's own events. Both requests need a signed-in, approved host. They need `supabase/migrations/20261226090000_host_reports.sql`; without it they answer 503.

| Method | Path                                                | Request / response                                                                |
| ------ | --------------------------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/api/host/reports?event=&session=&from=&to=`       | `{report}`                                                                        |
| GET    | `/api/host/reports/export` with the same four names | A CSV file, `tixwix-<from>-to-<to>.csv`, with one line for each row of the report |

`event` and `session` are ids. Without `event` the report is about all of the caller's events, and `session` needs its `event`. `from` and `to` are calendar days in Dhaka such as `2026-12-01`; both are included, and at most 366 days are allowed. Give both or neither: without them the report covers the last 30 days, today included. An empty value counts as left out.

**Every number of a period is a sum over the same rows.** A row is a ticket that was sold, a refund for one ticket that succeeded, or a ticket that was used at the door, and it counts on the Dhaka day on which that happened. So `totals`, `days`, `events` or `categories`, `sessions` and the file always agree. Only confirmed bookings are in it.

The figures in `totals`, and in every part of the report:

| Field                                         | Meaning                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `sold`                                        | Tickets sold                                                                            |
| `gross_minor`, `discount_minor`, `paid_minor` | Ticket prices, discounts, and the first less the second. All money is in paisas.        |
| `refunded`, `refunded_minor`                  | Tickets paid back, and how much. The amount is positive.                                |
| `net_minor`                                   | Paid less refunded. **Negative** when more went back in the period than was sold in it. |
| `attended`                                    | Tickets used at the door. A ticket that was paid back is never one of them.             |

The rest of a `report`:

| Field                                                  | Meaning                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event_id`, `session_id`, `from`, `to`, `generated_at` | What was asked, and when it was answered                                                                                                                                                                                                                                                              |
| `days`                                                 | Figures by `day`, only for days on which something happened                                                                                                                                                                                                                                           |
| `events`                                               | Figures by event (`id`, `title`) when no event was chosen, otherwise null                                                                                                                                                                                                                             |
| `categories`                                           | Figures by ticket type (`id`, `name`) when one was, otherwise null                                                                                                                                                                                                                                    |
| `sessions`                                             | Each session of the chosen event (`id`, `starts_at`, `canceled_at`), otherwise null. The figures are missing when nothing happened in the period. `now` is about **this moment** and not about the period: `capacity`, `sold`, `held`, `remaining`, `refund_pending` (part of `sold`) and `attended`. |
| `open_refunds`                                         | `tickets` and `amount_minor` that were asked back and are not decided. They are in no total.                                                                                                                                                                                                          |
| `choices`                                              | The events that can be chosen, and the sessions of the chosen one                                                                                                                                                                                                                                     |

In the file a refund has a negative amount and a visit has 0, so the column "Amount (BDT)" adds up to `net_minor`. There is no line with a total. It is UTF-8 with a byte order mark, and a text that a spreadsheet would run as a formula has an apostrophe before it.

| Status | When                                                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 401    | Nobody is signed in                                                                                                                               |
| 403    | Not an approved host. An administrator who hosts nothing gets this too.                                                                           |
| 404    | Not the caller's event, or no such one, or a session of another event. They are not told apart.                                                   |
| 422    | An id or a date that is not one, only one date, more than 366 days (`fields` says which), or a file of more than 100,000 rows (`PERIOD_TOO_LONG`) |
| 503    | On a database without the migration: "Reports are not ready on this site yet.", `REPORTS_UNAVAILABLE`. For the file also `CHANGED`: try again.    |

No answer and no line of the file names a customer, a booking or a ticket code.

## Private events and guests

The host of a private event invites guests, and only a guest who accepted can buy. The rules are in the database, in `supabase/migrations/20261228090000_private_events.sql`, and in [the document](private-events.md). An event has a `visibility`, `public` or `private`. It is missing on a database without the migration, and can be left out when an event is saved, which then changes nothing.

| Method | Path                                | Request / response                                                              |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------- |
| GET    | `/api/host/events/[id]/guests?page` | `{places, promised, guests, page, has_more}`, for the host of the event         |
| POST   | `/api/host/events/[id]/guests`      | `{email, ticket_limit, reply_by}` → 201 `{invitation}`                          |
| POST   | `/api/host/invitations/[id]`        | `{"action":"withdraw"}` → `{invitation}`                                        |
| POST   | `/api/invitations/[id]`             | `{"action":"accept"}` or `{"action":"decline"}` → `{invitation}`, for the guest |

An invitation has `id`, `email`, `ticket_limit`, `reply_by`, `state` (`open`, `accepted`, `declined`, `withdrawn` or `expired`), `answered_at` and `used`: active holds, and tickets bought that are not canceled. A guest who asks for `/api/events/[slug]`, its reviews or `/api/sessions/[id]/availability` has to be signed in; everybody else gets 404. A purchase without an accepted invitation, or over the limit, answers 409 with a sentence that says which.

## Payment

The steps, the test accounts and the receipt are in [the document](payments-and-payouts.md).

| Method | Path                                                      | Request / response                                                                                                     |
| ------ | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/reservations/[id]/payment-attempts`                 | `{idempotency_key, quote_version, refund_policy_id}` → 201 `{attempt}`                                                 |
| POST   | `/api/reservations/[id]/payment-attempts/[attemptId]/pay` | `{method}`, the id of a test account → `{receipt}`. For the buyer, on an open attempt. The server decides how it ends. |

A refund that is asked for with `{"action":"refund"}` on `/api/reservations/[id]/care` is settled in the same request. `{"action":"settle","refund_id"}` finishes one that is still processing.

## Earnings and payouts

What a host earned and asked to be paid. No real money moves. They need `supabase/migrations/20261229090000_host_payouts.sql`; without it every request answers 503 with the code `PAYOUTS_UNAVAILABLE`. The rules are in [the document](host-payouts.md). Accounts and statements also need `20270103090000_payments_and_payouts.sql` ([document](payments-and-payouts.md)); without it a payout is requested with `{}`.

| Method | Path                                | Request / response                                                                                                   |
| ------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/host/earnings?page`           | `{earnings, payouts, page, has_more}`, for an approved host                                                          |
| POST   | `/api/host/payout-account`          | `{kind, holder, provider, last4}` → `{account}`. `kind`: `bank` or `wallet`. More than 4 digits are refused.         |
| POST   | `/api/host/payouts`                 | `{amount_minor}` as the page showed it → 201 `{payout}`, or 409 when there is nothing, no account, or another amount |
| GET    | `/api/payouts/[id]/statement`       | The statement as CSV, for the payout's host and administrators. 404 for others and for a rejected payout.            |
| GET    | `/api/admin/settlements?list=&page` | `{settlements, page, has_more}`. `list` is `requested` (the default) or `decided`.                                   |
| POST   | `/api/admin/settlements/[id]`       | `{"action":"approve"}` or `{"action":"reject","note"}` → `{settlement}`, or 409 if decided                           |

`earnings` has `fee_percent`, `totals` and `parts`: `payable`, `waiting`, `canceled`, `requested` and `approved`, which add up to `totals`. Each has `sales_minor`, `refunds_minor` (positive), `fee_minor` and `amount_minor`, in paisas. `payable` can be below zero after a refund.

## Complaints and points

They need `supabase/migrations/20261231090000_complaints_and_points.sql`; without it every request answers 503 with the code `AFTERCARE_UNAVAILABLE`. The rules are in [the document](complaints-and-points.md).

| Method | Path                                | Request / response                                                                                         |
| ------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| POST   | `/api/reservations/[id]/points`     | `{points}` → `{reservation}`, for the customer. 0 takes them away. 409 says how many can be used.          |
| POST   | `/api/reservations/[id]/complaints` | `{topic, body}` → 201 `{complaint}`, for the buyer. `topic`: `tickets`, `event`, `refund`, `other`.        |
| POST   | `/api/complaints/[id]`              | `{"action":"reply","body"}`, `{"action":"solve"}` or `{"action":"pass_on"}` → `{complaint}`, for the buyer |
| POST   | `/api/host/complaints/[id]`         | `{body}` → `{complaint}`, for the event's host                                                             |
| POST   | `/api/admin/complaints/[id]`        | `{outcome, note}` → `{complaint}`, for administrators. `outcome`: `accepted` or `rejected`.                |

A reservation has `points`: `used`, `most` (how many can be used on it now), `earns` and `value_minor`.

## Reviews by people who were there

Somebody who was let in at the door reviews the event, once. The rules are in the database, in `supabase/migrations/20261227090000_attendee_ratings.sql`, and in [the plan](attendee-reviews/PLAN.md). In the code they are called ratings, because an "event review" is already the decision about a listing.

| Method | Path                                     | Who                 | Request / response                                                                        |
| ------ | ---------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------- |
| GET    | `/api/events/:slug/reviews?page=1`       | Everybody           | `{ratings, page, has_more}`, ten reviews a page, the newest first                         |
| GET    | `/api/me/reviews?page=1`                 | Customers           | `{visits, page, has_more}`: events they have been to that are over, 25 a page             |
| POST   | `/api/me/reviews`                        | Customers           | `{event_id, stars, body}` → `{review}`. Sent again it changes the same review.            |
| POST   | `/api/reviews/:id/report`                | Everybody signed in | `{reason, note}` → `{reported: true}`. `reason`: `offensive`, `private`, `spam`, `other`. |
| GET    | `/api/admin/reviews?list=waiting&page=1` | Administrators      | `{cases, page, has_more}`, 25 a page. `list` is `waiting` or `hidden`.                    |
| POST   | `/api/admin/reviews/:id`                 | Administrators      | `{version, action, note}` → `{case}`. `action`: `keep`, `hide` (needs a note), `restore`. |

`ratings` has `count`, `average` (one decimal, or null), `spread` (how many gave 1, 2, 3, 4 and 5 stars), `organizer` with the `count` and `average` of all events by the same organizer, and `reviews`. A review there has `id`, `stars`, `body`, `name` (null for an account without one), `created_at` and `edited`. Only the month of `created_at` is right: it is the first moment of that month in Dhaka. There is no address, ticket, booking or id of a person in it. Hidden reviews are in none of these numbers.

A visit has `event_id`, `event_title` as it was sold, `venue_name`, `starts_at`, `slug` (null when the event is not public now) and `review`: null, or `id`, `stars`, `body`, `created_at`, `updated_at` and `hidden_reason`. An event is only in the list when a ticket the caller has now was used there and the session is over. The buyer of a ticket that was passed on does not get it.

`stars` is a whole number from 1 to 5. `body` and the notes are plain text and can be left out: at most 1000 characters for `body` and 500 for a note, where one emoji counts as one. White space around a text and control characters are dropped.

A case has the review with its `version`, `event_id`, `event_title`, `hidden_reason`, `waiting`, the `reports` since the last decision (`reason`, `note`, `created_at`, never who sent them) and the `decisions`, the latest first, with the words they were about. Send the `version` that the administrator read.

| Status | When                                                                                                                                                                                                                                                                                                 |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 401    | Nobody is signed in. Reading an event's reviews needs no account.                                                                                                                                                                                                                                    |
| 403    | Not a customer, or not an administrator                                                                                                                                                                                                                                                              |
| 404    | The event is not public, or the review is hidden, not public or does not exist. They are not told apart.                                                                                                                                                                                             |
| 409    | With a sentence to show. Writing: the caller was not let in (the same answer for an event that does not exist), it is not over yet, or it is their own event. Reporting: their own review. Deciding: the author changed it, it was decided already, or it is about the caller's own event or review. |
| 422    | A value is not right. `fields` says which.                                                                                                                                                                                                                                                           |
| 503    | On a database without the migration: "Reviews are not ready on this site yet.", `REVIEWS_UNAVAILABLE`. The three lists do not answer 503 there: an event's reviews are a 404, and the other two are empty.                                                                                           |

# Showtimes, ticket types and sales rules

They need `supabase/migrations/20261230090000_showtimes_and_sales_rules.sql`. The rules are in the database and in [the document](showtimes-and-sales-rules.md). Without the migration an event has no `customer_limit`, and what follows is ignored when it is sent.

An event is saved with the same requests as before. `data` can also have:

| Field            | Meaning                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `hall`           | Which hall of the venue, at most 100 characters. Empty is the main hall.                                                                 |
| `customer_limit` | 1 to 20 tickets for one customer over all showtimes, or null                                                                             |
| `sessions`       | 1 to 20 of `{id,starts_at,ends_at}`, in Dhaka time as `2099-12-20T19:00`                                                                 |
| `tickets`        | 1 to 8 of `{id,name,price,capacity,sale_starts_at,sale_ends_at}`, with the price in BDT. An empty sale date means no limit on that side. |

A list is complete: a row whose `id` is null is new, and one that is missing is removed. A field that is left out changes nothing. A refusal is a 409 or 422 with a sentence for people in `error`: a hall conflict when an event is submitted, approved or rescheduled, and "Not on sale yet", "The sale has ended" or "This is over the limit" when tickets are reserved.

## The assistant

These need `DEEPSEEK_API_KEY` and `supabase/migrations/20270101090000_event_assistant.sql`; without them every request answers 503 with the code `ASSISTANT_UNAVAILABLE`, as it does when DeepSeek does not answer. Too many questions are a 429. See [the document](assistant.md).

| Method | Path                                      | What it does                                                                                                                                                |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/assistant`                          | `{question, earlier?}` → the same answer as below, about upcoming events and the rules of the site. `events` in an answer lists other events that it names. |
| POST   | `/api/events/[slug]/assistant`            | `{question, earlier?, booking?}` → `{answer, sources, suggestion}`, for signed-in people. `answer` is null when no source covers it.                        |
| POST   | `/api/host/events/[id]/knowledge`         | `{id, kind, title, body, published}` → `{entry}`, for the event's host. `id` is null for a new entry (201).                                                 |
| POST   | `/api/host/events/[id]/knowledge/[entry]` | `{"action":"delete"}` → `{deleted}`, for the event's host                                                                                                   |
