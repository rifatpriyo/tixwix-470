# Division 1 JSON API

**Applies to TixWix version 0.1** (`0.1.0` in package metadata).

All routes execute in the Node.js runtime. Private responses use `Cache-Control: private, no-store`. Requests and responses are JSON except for email callbacks, which redirect.

For browser mutations send `Content-Type: application/json` and same-origin requests; cookies are managed by the server. The allowed origin is `APP_URL`, falling back to `https://VERCEL_URL` on Vercel. For a future native client, authenticate and refresh tokens with Supabase Auth, then send `Authorization: Bearer ACCESS_TOKEN` to the business APIs. Native clients must store tokens securely. Browser login/register routes return session cookies, not access/refresh token JSON.

| Method | Path                                                 | Access                 | Request / response                                                                                     |
| ------ | ---------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------ |
| POST   | `/api/auth/register`                                 | Visitor, same origin   | `{display_name,email,password}` → 201, `authenticated` plus `redirect` or email-confirmation `message` |
| POST   | `/api/auth/login`                                    | Visitor, same origin   | `{email,password}` → `authenticated`, `redirect` and session cookies                                   |
| POST   | `/api/auth/logout`                                   | Same-origin browser    | `{}` → clears current session cookies and returns `redirect`                                           |
| GET    | `/auth/callback?code=...`                            | PKCE callback          | Exchanges code; redirects to dashboard or a safe login error                                           |
| GET    | `/auth/confirm?token_hash=...&type=email`            | Signup email callback  | Verifies token hash; redirects to dashboard or safe login error                                        |
| GET    | `/api/me`                                            | Authenticated          | `{user:{id,email,roles},profile}`                                                                      |
| PATCH  | `/api/me`                                            | Authenticated owner    | `{display_name}` → `{profile}`; protected fields are rejected                                          |
| GET    | `/api/host-applications`                             | Authenticated          | Own `{application,applications,reviews}`; current application is null before first submission          |
| POST   | `/api/host-applications`                             | Authenticated non-host | `{organizer_name,contact_email,contact_phone,description}` → 201 `{application}`                       |
| GET    | `/api/host`                                          | Approved host          | `{host}` with the caller's approved organizer information                                              |
| GET    | `/api/admin/host-applications?status=pending&page=1` | Administrator          | `{applications,total,page,pageSize}`; status: pending, approved, rejected or all; 20 rows/page         |
| GET    | `/api/admin/host-applications/:id`                   | Administrator          | Selected `{application,applications,reviews}` including the applicant's previous submissions           |
| POST   | `/api/admin/host-applications/:id/review`            | Administrator          | `{decision:"approved"\|"rejected",feedback?:string}` → `{application}`                                 |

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

The answer to an offer is the same whether or not the address has an account. TixWix sends no emails yet, so the sender has to tell the recipient.

At the door, `POST /api/admission/check-in` answers `{result:{status:"invalid",reason:"transferred"}}` for a code that was replaced when its ticket was passed on. In `GET /api/host/events/:id/operations` each session also has `passed_on`: how many of its unused tickets somebody other than the buyer has.
