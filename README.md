<div align="center">

<a href="https://tixwix-470.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/images/readme/hero-light.webp">
    <img src="docs/images/readme/hero-dark.webp" width="100%" alt="TixWix. Be part of something live. A football stadium in 3D, a seat map on a phone and a ticket with its QR code.">
  </picture>
</a>

<br>
<br>

<a href="https://tixwix-470.vercel.app"><img src="https://img.shields.io/badge/Open_the_live_site-35d0ac?style=for-the-badge&logo=vercel&logoColor=04211a" alt="Open the live site" height="36"></a>

<br>

[![Checks](https://img.shields.io/github/actions/workflow/status/rifatpriyo/tixwix-470/ci.yml?branch=main&label=checks&labelColor=101d19&color=35d0ac)](https://github.com/rifatpriyo/tixwix-470/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-35d0ac?labelColor=101d19&logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-35d0ac?labelColor=101d19&logo=react&logoColor=white)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-35d0ac?labelColor=101d19&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-35d0ac?labelColor=101d19&logo=supabase&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D_halls-35d0ac?labelColor=101d19&logo=threedotjs&logoColor=white)

**[See your seat](#see-your-seat-before-you-buy-it)** ·
**[From seat to door](#from-the-seat-to-the-door)** ·
**[Features](#everything-it-does)** ·
**[Architecture](#how-it-is-built)** ·
**[Run it](#run-it-in-two-commands)** ·
**[Docs](#documentation)** ·
**[Team](#team)**

</div>

<br>

TixWix is a ticket platform for Bangladesh. Visitors find an event, look at the stage from the exact seat they want, and walk in with a QR code. Organizers plan their halls, sell, check people in and read their numbers. Administrators keep it all honest.

> [!NOTE]
> TixWix runs in **test mode**. Payments and payouts are simulated, no money moves, and tickets are not valid at a real venue.

<br>

## See your seat before you buy it

<img src="docs/images/readme/stadium-flight.webp" width="100%" alt="The camera flies from above a football stadium down to one seat in the west stand, and back.">

Recorded in TixWix itself. Every hall is drawn live from the event's own seats: a concert hall, a cinema, a comedy club, an auditorium, or a full football stadium with players and a crowd. Click a seat twice and you are sitting in it.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/readme/seat-light.webp">
  <img src="docs/images/readme/seat-dark.webp" width="100%" alt="The view of the stage from seat G10 in the stalls, beside the two chosen tickets and their price.">
</picture>

- **Best seats together.** Say how many you are and what you want to spend. TixWix picks the best free seats side by side.
- **Yours for ten minutes.** Chosen seats are held while you pay, and two people can never hold the same one.
- **Works without 3D.** The seat map does everything the hall does, also by keyboard and on a small phone.

<br>

## From the seat to the door

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/readme/phones-light.webp">
  <img src="docs/images/readme/phones-dark.webp" width="100%" alt="Four phones: a seat map, a ticket with its QR code, the green screen at the door that says Entry accepted, and the chat with the assistant.">
</picture>

<table>
<tr>
<td width="25%" valign="top"><b>Choose</b><br>Tap seats on the map, or let TixWix find them.</td>
<td width="25%" valign="top"><b>Carry</b><br>Every ticket has its own QR code. Pass one on, and the old code stops working.</td>
<td width="25%" valign="top"><b>Enter</b><br>The door scans with any phone. A code lets one person in, once.</td>
<td width="25%" valign="top"><b>Ask</b><br>The assistant answers in English or Bangla, and names its sources.</td>
</tr>
</table>

<br>

## A workspace for organizers

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/readme/report-light.webp">
  <img src="docs/images/readme/report-dark.webp" width="100%" alt="A host's report: tickets sold, net sales, refunds, visitors, and a chart of sales day by day.">
</picture>

Hosts see what sold, what went back and who came, for any period, and download the same numbers as a file.

<br>

## Everything it does

<table>
<tr>
<td width="50%" valign="top">

### 🎟️ For visitors

- Search by title, category, city, date, price and availability
- 3D halls and the view from each seat
- Seats held for ten minutes during checkout
- Promo codes, loyalty points and receipts
- QR tickets to show or download
- Refunds with their status, step by step
- Send a ticket to somebody else
- A waitlist for sold-out events
- Notices on the site and by email
- Reviews, only by people who were there
- Help with a booking, and complaints with a case number

</td>
<td width="50%" valign="top">

### 🎤 For organizers

- Drafts that save, with a preview of the public card
- Halls of up to 600 seats, with sections, a balcony, several prices and accessible seats
- Up to 20 showtimes, and no double-booked halls
- Ticket types with their own sale dates, and a limit per customer
- Private events for invited guests
- Promo campaigns
- Cancel or move a session, and every buyer is told
- Check-in by camera or by code
- Reports with a CSV file
- Earnings, payout requests and statements

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🛡️ For administrators

- Approve organizers and review each event before it goes live
- Send an event back with feedback
- Decide on complaints and reported reviews
- Settle payouts and check uncertain payments

</td>
<td width="50%" valign="top">

### ✨ For everybody

- An AI assistant that only answers from its sources
- Dark and light, with one switch called House lights
- Bangla titles and descriptions, set in a proper Bangla typeface
- Keyboard use and automated accessibility checks on the main pages

</td>
</tr>
</table>

<br>

## How it is built

TixWix follows MVC. A request goes down one path, and the last word is always the database's: it decides who may read a row, whether a seat is free and whether a sale is open.

```mermaid
flowchart LR
  V["<b>Views</b><br/>src/app<br/>src/components"] --> C["<b>Controllers</b><br/>src/controllers"]
  C --> S["<b>Services</b><br/>src/services"]
  S --> R["<b>Repositories</b><br/>src/repositories"]
  R --> D[("<b>Supabase</b><br/>PostgreSQL<br/>Auth · Storage")]
  S -.-> A["AI model"]
  W["Worker<br/>GitHub Actions"] --> D
  W -.-> M["Email"]

  classDef app fill:#0f2f27,stroke:#35d0ac,color:#f0f5f1
  classDef out fill:#172923,stroke:#6b8f83,color:#f0f5f1
  class V,C,S,R,D app
  class A,W,M out
```

And this is what happens to a seat:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Free
  Free --> Held: chosen
  Held --> Free: 10 minutes pass
  Held --> Sold: payment confirmed
  Sold --> Used: scanned at the door
  Sold --> Free: refunded
  Used --> [*]

  classDef seat fill:#0f2f27,stroke:#35d0ac,color:#f0f5f1
  class Free,Held,Sold,Used seat
```

| Part          | Made with                                                        |
| ------------- | ---------------------------------------------------------------- |
| Website       | Next.js 16 (App Router), React 19, TypeScript                    |
| Look          | Tailwind CSS 4, shadcn/ui, Geist and Anek Bangla                 |
| 3D            | Three.js, with every room, seat and texture made in code         |
| Data          | Supabase PostgreSQL with Row Level Security, Auth and Storage    |
| Email         | Nodemailer, sent by a scheduled worker                           |
| Hosting       | Vercel, from `main`                                              |
| Tests         | Vitest, Playwright, axe, and real PostgreSQL for the race tests  |

<br>

## Run it in two commands

You need Node 22.23.4 or 24 LTS. No account, no keys, no database to set up.

```bash
npm ci
npm run demo:local
```

Open <http://127.0.0.1:3000>. The whole site is there, with invented events, bookings and accounts for a customer, two hosts and an administrator. The terminal shows how to sign in. Everything lives in memory, and Ctrl+C ends it.

<details>
<summary><b>Run it with your own Supabase project</b></summary>

<br>

Copy `.env.example` to `.env.local` and fill in:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
APP_URL=http://127.0.0.1:3000
```

Apply the migrations in `supabase/migrations` to that project, then run `npm run dev`. The [setup guide](docs/setup.md) has every step: sign-in, the first administrator, email, sample events and publishing on Vercel.

</details>

<details>
<summary><b>Run the checks</b></summary>

<br>

| Command                 | What it checks                                                 |
| ----------------------- | -------------------------------------------------------------- |
| `npm run lint`          | Code style                                                     |
| `npm run typecheck`     | Types                                                          |
| `npm test`              | Rules, controllers, and the migrations on embedded PostgreSQL  |
| `npm run test:postgres` | Races, such as two buyers for one seat, on native PostgreSQL   |
| `npm run build`         | The production build, needed before the browser tests          |
| `npm run test:e2e`      | Public pages in a browser, on a computer and a phone           |
| `npm run test:flow`     | Whole journeys in the real app, from a draft to the door       |

More about them, and about the design lab, is in [Development](docs/development.md).

</details>

<br>

## Documentation

| Start here                                | Features                                                                                                                             | Money and messages                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| [Setup and publishing](docs/setup.md)     | [Halls with sections](docs/seating-sections.md)                                                                                      | [Checkout and check-in](docs/sprint-2-division-2.md)      |
| [Development](docs/development.md)        | [Showtimes and sales rules](docs/showtimes-and-sales-rules.md)                                                                       | [Payments and payouts](docs/payments-and-payouts.md)      |
| [Architecture](docs/architecture.md)      | [Private events](docs/private-events.md)                                                                                             | [Host earnings](docs/host-payouts.md)                     |
| [Account API](docs/api.md)                | [Passing on a ticket](docs/ticket-transfer/RESULT.md)                                                                                | [Refunds and waitlist](docs/sprint-3-division-1.md)       |
| [Event API](docs/division-2-api.md)       | [Reviews](docs/attendee-reviews/RESULT.md) and [reports](docs/host-reports/RESULT.md)                                                 | [Complaints and points](docs/complaints-and-points.md)    |
| [Design](docs/ui-overhaul/RESULT.md)      | [The stadium](docs/stadium.md) and [the assistant](docs/assistant.md)                                                                | [Notices by email](docs/email-notices.md)                 |

<br>

## Team

<table>
<tr>
<td align="center" valign="top" width="33%">
<a href="https://github.com/rifatpriyo"><img src="https://github.com/rifatpriyo.png?size=160" width="96" alt=""><br><b>Rifat Bin Sadeque</b></a><br>
<sub>Accounts, checkout, tickets and check-in, halls, private events, payouts, the assistant and the stadium</sub>
</td>
<td align="center" valign="top" width="33%">
<a href="https://github.com/LIKHANMAJUMDER"><img src="https://github.com/LIKHANMAJUMDER.png?size=160" width="96" alt=""><br><b>Likhan Majumder</b></a><br>
<sub>Events and their review, search, refunds, rescheduling, waitlist, notices and passing on tickets</sub>
</td>
<td align="center" valign="top" width="33%">
<a href="https://github.com/mercyous14"><img src="https://github.com/mercyous14.png?size=160" width="96" alt=""><br><b>Maisha Maliha</b></a><br>
<sub>Seat map and seat holds, the first 3D view, reports, reviews, complaints and points</sub>
</td>
</tr>
</table>

<br>

## Credits and licence

The 3D stadium in [`src/lib/hall/stadium`](src/lib/hall/stadium) is adapted from [StadiView](https://github.com/thebuggeddev/football-stadium). That folder has its own licence, the [PolyForm Noncommercial License 1.0.0](src/lib/hall/stadium/LICENSE.md), and is for **noncommercial use only**. A real ticket business needs a commercial licence from its author, or has to replace the folder.

Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>

Events, people and venues in the pictures above are invented. Where every image and typeface comes from is in [Assets](docs/assets.md).

<div align="center">
<br>
<a href="https://tixwix-470.vercel.app"><b>Find something to go to →</b></a>
</div>
