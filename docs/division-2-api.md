# Division 2 JSON API

All endpoints use Node.js Route Handlers. Responses are `private, no-store`. Public routes always query as an anonymous visitor, including when the caller has an administrator session. Protected routes validate the Supabase identity and read database roles. Cookie mutations require the application Origin; native clients can send a Supabase `Authorization: Bearer <access_token>` header. No client role or owner ID authorizes an operation.

| Method and route                                      | Access / response                                                                                                            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/events?q=&category=&location=&date=&page=1` | Public catalogue, published events with an upcoming or ongoing session; `{ events, total, page, pageSize: 12 }`              |
| `GET /api/events/[slug]/calendar?session=`            | The chosen session, or the next open one, of a published event as `text/calendar`; otherwise 404                             |
| `GET /api/events/[slug]`                              | Published event details, otherwise 404; `{ event }`                                                                          |
| `GET /api/event-posters/[id]`                         | Current poster bytes; public only while the event is published, otherwise owner/reviewer only                                |
| `GET /api/host/events?page=1&status=all`              | Owning host's records with private review history; 20 per page                                                               |
| `POST /api/host/events`                               | Approved host creates an incomplete or complete draft; 201 `{ event }`                                                       |
| `GET /api/host/events/[id]`                           | Owner only; `{ event, reviews }`                                                                                             |
| `PUT /api/host/events/[id]`                           | Owner saves a draft; a published event becomes draft atomically                                                              |
| `POST /api/host/events/[id]/poster`                   | Owner uploads multipart `poster`; 201 `{ path }`. Apply the returned path in a separate save. Pending events reject uploads. |
| `POST /api/host/events/[id]/submit`                   | Owner submits the saved draft or correction; `{ event }`                                                                     |
| `GET /api/admin/events?status=pending_review&page=1`  | Administrator queue; 20 per page                                                                                             |
| `GET /api/admin/events/[id]`                          | Administrator detail and history                                                                                             |
| `POST /api/admin/events/[id]/review`                  | Administrator requests changes or publishes a pending event                                                                  |

Create/save example (use `version: null` for creation; current integer version for edits):

```json
{
  "version": null,
  "poster": null,
  "data": {
    "title": "Dhaka Unplugged",
    "description": "An evening of acoustic music with local artists.",
    "category": "concert",
    "venue_name": "Acoustic Hall",
    "address": "12 Dhanmondi Road",
    "city": "Dhaka",
    "starts_at": "2027-12-20T18:00",
    "ends_at": "2027-12-20T21:00",
    "ticket_name": "General Admission",
    "price": "500.00",
    "capacity": "100"
  }
}
```

Times in this JSON contract are Dhaka local `YYYY-MM-DDTHH:mm`; persisted timestamps are `timestamptz`. Empty strings and null ticket values permit incomplete drafts. Provided prices must be nonnegative with at most two decimal places; capacity must be a positive integer. Prices are stored in integer paisa (`500 BDT = 50000`). End time must follow start time. The editor handles one session and one ticket category; separate tables and public output support multiple records as a foundation for later divisions.

Submit: `{ "version": 2, "action": "submit" }`. Review: `{ "version": 3, "action": "request_changes", "feedback": "Specify the entrance." }` or `{ "version": 6, "action": "publish" }`. A correction reason is mandatory. Concurrent/repeated decisions return HTTP 409 once the version changes; they never append duplicate history or overwrite the winning review. Refresh before retrying. Opening the editor is read-only.

Validation errors return HTTP 422 with `{ error, code, fields }`; `fields` uses editor keys such as `ends_at`, `price`, and `capacity`. An incomplete submission leaves the stored draft unchanged. Other common responses are 401, 403, 404, 409 and 503. Poster uploads validate JPEG/PNG/WebP MIME type, signature and a maximum 5 MiB size; object names are immutable and ownership is checked again in Storage and the save transaction. Uploaded but unsaved objects remain private. Published posters cannot be overwritten or deleted through direct Storage APIs. No signed public URL is handed out.

Public filtering is performed in PostgreSQL: case-insensitive literal title substring, exact category, case-insensitive city substring, and a Dhaka calendar-day session-start range combine with AND. Allowed categories: `sports`, `concert`, `movie`, `comedy`, `other`. Pagination is bounded to pages 1–1000 with 12 results per page, ordered by upcoming session then event ID. Price, availability, date ranges and sorting came later: see "Catalogue search" below. Public output has the organizer display name, but no organizer contacts or moderation history.

Database writes go through invoker RPC wrappers calling guarded functions in the non-exposed `private` schema. Those functions lock the parent row, validate identity/ownership/version, change children/status, and append transition history in one transaction. Application roles have no direct DML grants on event tables. All event tables have RLS; the detail view uses `security_invoker=true`. Public queries, including child table access, enforce publication independently of the website.

References checked during implementation: [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [PostgREST custom HTTP errors](https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes), [Next.js Route Handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route).

## Catalogue search

`GET /api/events` also accepts these optional parameters. Existing requests and response fields keep their meaning.

- `when`: `today`, `weekend` (Friday and Saturday) or `week` (today and the six days after it), in Dhaka days. `date` wins when both are sent.
- `min`, `max`: BDT. An event matches when one of its ticket prices is in the range.
- `available=1`: only events that still have a ticket to sell.
- `sort`: `soonest` (default), `price` (lowest starting price first) or `newest` (first published last).

Each event then carries `booking`: `open`, `sold_out` or `closed`. The response carries `full_filters`. It is `false` when the database does not have the `browse_events` function yet, which `supabase/migrations/20261222140000_catalogue_filters.sql` adds. In that case the parameters above are ignored, except `when=today`, and `booking` is absent. Clients should then hide those controls, as the website does. The server looks for the function again every minute, so applying the migration needs no restart.

## Seating

These need `supabase/migrations/20261223090000_seating_sections.sql`. See the [note for the owner](seating-sections.md).

`GET /api/host/events/[id]/seating` returns `{ seating }` to the owning host or an administrator. `seating` is `null` when the database does not have the migration.

```json
{
  "seating": {
    "event_id": "…",
    "version": 4,
    "room": null,
    "preview": "concert",
    "locked": false,
    "categories": [
      {
        "id": "…",
        "name": "Stalls",
        "price_minor": 80000,
        "kind": "numbered",
        "capacity": 278
      }
    ],
    "sections": [
      {
        "name": "Stalls",
        "category_id": "…",
        "level": "floor",
        "beside": false,
        "rows": 14,
        "columns": 20,
        "aisles": [5, 15],
        "accessible": ["A1"],
        "blocked": ["N1", "N2"]
      }
    ]
  }
}
```

- `room` is what the host chose, or `null`. `preview` is the room to draw: `concert`, `cinema`, `comedy`, `sports` or `auditorium`.
- `locked` is true once someone has held or booked a mapped seat. The layout can no longer change.
- `beside` puts a section next to the one before it, on the same level. Otherwise it stands behind it.
- `aisles` lists the seat numbers that an aisle follows.

`PUT /api/host/events/[id]/seating` replaces the layout. Only the owning, approved host may use it.

```json
{
  "version": 4,
  "layout": {
    "room": "concert",
    "categories": [
      { "id": "…", "name": "Stalls", "price_minor": 80000 },
      { "id": null, "name": "Balcony", "price_minor": 50000 }
    ],
    "sections": [
      {
        "name": "Stalls",
        "category": 0,
        "level": "floor",
        "beside": false,
        "rows": 14,
        "columns": 20,
        "aisles": [5, 15],
        "accessible": ["A1"],
        "blocked": ["N1", "N2"]
      },
      {
        "name": "Balcony",
        "category": 1,
        "level": "balcony",
        "beside": false,
        "rows": 6,
        "columns": 20,
        "aisles": [10],
        "accessible": [],
        "blocked": []
      }
    ]
  }
}
```

The answer is `{ message, seating }`. `category` is a place in the `categories` list, counted from 0. A category with `id: null` is new. The first category is the one the event editor also shows. Limits: 1–8 prices, 1–8 sections, 26 rows and 40 seats in a row per section, 6 aisles per section, 48 seats from wall to wall, 30 rows deep on the floor and 12 on the balcony, and 600 seats in total. Floor sections come first. Every price needs at least one seat for sale.

The older body `{ version, category_id, rows, columns }` still works and answers `{ message }`. Errors: 422 with a sentence that says what is wrong, 403 for someone else's event, and 409 for an old version, a layout with bookings, or a database without the migration.

`GET /api/sessions/[id]/availability` gained optional fields. Older clients can ignore them.

- `sections`: `{ name, level, beside, aisles }` for each section, in the order of the hall. `aisles` may be `null` for layouts from the older request. In that case, draw one aisle in the middle of rows of ten or more.
- On a seat: `level: "balcony"`, `accessible: true` and `blocked: true`, only when they apply. A blocked seat also has `available: false`.
- `preview` now names the room to draw. A database without the migration answers `concert-hall-v1` for every event; choose the room from the event's category then.

A seat's `label` is unique in its section, not in the hall: two sections can both have an A1. Show `section` with it when there is more than one section.

Check-in answers may carry `label` (the section and seat) and `category_name`.

## Poster sizes and caching

`GET /api/event-posters/[id]` accepts two optional parameters. Without them it returns the original file, as before.

- `w`: 320, 640, 960 or 1280. Returns WebP at that width, never enlarged. Any other value is a 422.
- `v`: the event version. When it equals the current version, the response is `private, max-age=86400`, so one browser may keep its copy for a day. Otherwise it is `no-store`. The response is never publicly cacheable, because a published event can be withdrawn. A browser that already holds a copy may show it until that day ends.
