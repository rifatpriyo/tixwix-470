// Fills the stand-in database (tests/support/stand-in.mjs) with a believable
// week: hosts, published events, drafts, bookings, refunds and a waitlist.
// Everything goes through the site's own steps, so nothing here can show a state
// that the real site could not reach. Two things are different, because the real
// site can only wait for them: some sales are moved into the past, or a report
// would have a single bar, and one event is ended, or nobody could review it.
// Used by scripts/demo-site.mjs and by tests/flow/accessibility.spec.ts.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { posterArt } from "../src/app/lab/poster-art.ts";
import { demoEvents, hosts } from "./demo-events.mjs";

/** Only good for a database that lives in this computer's memory. */
export const password = "house-lights-2026";
export const accounts = {
  customer: "customer@demo.test",
  guest: "guest@demo.test",
  regular: "regular@demo.test",
  host: "host@demo.test",
  sports: "sports@demo.test",
  admin: "admin@demo.test",
  applicant: "applicant@demo.test",
  visitor: "visitor@demo.test",
};
const names = {
  customer: "Nusrat Jahan",
  guest: "Arif Hossain",
  regular: "Bela Rahman",
  host: "Tin Roof Collective",
  sports: "Northside Sports",
  admin: "Site Administrator",
  applicant: "Rupa Akter",
  visitor: "Tanvir Alam",
};
const day = 24 * 3_600_000;

/** Films that do not exist, because real ones need licensed posters. */
const films = [
  {
    key: "last-ferry-to-barishal",
    title: "The Last Ferry to Barishal",
    text: "A captain has one night to bring his boat home before the river is closed for good.",
    art: 2,
    opens: 1,
  },
  {
    key: "paper-lantern-planet",
    title: "Paper Lantern Planet",
    text: "Two sisters build a rocket out of festival paper, and it flies. An animated film for ages six and up.",
    art: 3,
    opens: 2,
  },
];

function unwrap(step, { data, error }) {
  if (error) throw new Error(`${step}: ${error.code ?? ""} ${error.message}`);
  return data;
}

export async function fillWorld(standIn, site) {
  for (const address of [standIn, site])
    if (new URL(address).hostname !== "127.0.0.1")
      throw new Error("This only fills the stand-in on this computer.");
  const connect = (key) =>
    createClient(standIn, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  const service = connect("sb_secret_standin");
  const people = {};
  for (const [name, email] of Object.entries(accounts)) {
    const { user } = unwrap(
      `Create ${email}`,
      await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: names[name] },
      }),
    );
    const db = connect("sb_publishable_standin");
    const { session } = unwrap(
      `Sign in ${email}`,
      await db.auth.signInWithPassword({ email, password }),
    );
    let cookie = "";
    people[name] = {
      id: user.id,
      db,
      /** The site's own API, as this person. */
      async api(path, body) {
        const reply = await fetch(`${site}/api/${path}`, {
          method: body ? "POST" : "GET",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
          body: body && JSON.stringify(body),
        });
        const answer = await reply.json();
        if (!reply.ok)
          throw new Error(`${path}: ${reply.status} ${JSON.stringify(answer)}`);
        return answer;
      },
      /** Opens a page in this person's session. */
      async visit(path) {
        if (!cookie) {
          const reply = await fetch(`${site}/api/auth/login`, {
            method: "POST",
            headers: { Origin: site, "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
          });
          cookie = reply.headers
            .getSetCookie()
            .map((line) => line.split(";")[0])
            .join("; ");
        }
        const reply = await fetch(site + path, { headers: { cookie } });
        if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
        await reply.text();
      },
    };
  }
  const { customer, guest, regular, admin, applicant } = people;
  unwrap(
    "Administrator",
    await service
      .from("user_roles")
      .insert({ user_id: admin.id, role: "admin" }),
  );

  const apply = async (person, organizer, email, about) =>
    unwrap(
      "Apply",
      await person.db.rpc("submit_host_application", {
        p_organizer_name: organizer,
        p_contact_email: email,
        p_contact_phone: "+8801700000000",
        p_description: about,
      }),
    );
  for (const [person, name] of [
    ["host", "live"],
    ["sports", "sports"],
  ]) {
    const { id } = await apply(
      people[person],
      names[person],
      accounts[person],
      hosts[name].about,
    );
    unwrap(
      "Approve",
      await admin.db.rpc("review_host_application", {
        p_application_id: id,
        p_decision: "approved",
        p_feedback: null,
      }),
    );
  }

  async function draft(host, event, sessions = event.sessions) {
    const [ticket, ...tickets] = event.tickets;
    const fields = {
      title: event.title,
      description: event.description,
      category: event.category,
      venue_name: event.venue[0],
      address: event.venue[1],
      city: event.venue[2],
      hall: event.venue[3] ?? "",
      ...sessions[0],
      ticket_name: ticket[0],
      price_minor: ticket[1] * 100,
      capacity: ticket[2],
      poster: null,
      ...(event.visibility && { visibility: event.visibility }),
      ...event.lists,
    };
    const save = async (id, version, poster) =>
      unwrap(
        `Save ${event.title}`,
        await host.db.rpc("save_event", {
          p_id: id,
          p_version: version,
          p_data: { ...fields, poster },
        }),
      );
    let saved = await save(null, null, null);
    if (event.poster?.art !== undefined) {
      const path = `${host.id}/${saved.id}/${randomUUID()}.webp`;
      const art = await sharp(
        Buffer.from(posterArt(event.category, event.poster.art)),
      )
        .webp({ quality: 88 })
        .toBuffer();
      unwrap(
        "Poster",
        await host.db.storage
          .from("event-posters")
          .upload(path, art, { contentType: "image/webp" }),
      );
      saved = await save(saved.id, saved.version, path);
    }
    let { version } = saved;
    if (event.layout)
      ({ version } = unwrap(
        `Seats of ${event.title}`,
        await host.db.rpc("save_seating", {
          p_event: saved.id,
          p_version: version,
          p_layout: await event.layout(saved.id),
        }),
      ));
    if (sessions.length > 1)
      unwrap(
        "Sessions",
        await service
          .from("event_sessions")
          .insert(sessions.slice(1).map((s) => ({ event_id: saved.id, ...s }))),
      );
    if (tickets.length)
      unwrap(
        "Tickets",
        await service.from("event_ticket_categories").insert(
          tickets.map(([name, taka, capacity]) => ({
            event_id: saved.id,
            name,
            price_minor: taka * 100,
            capacity,
          })),
        ),
      );
    return { id: saved.id, slug: saved.slug, version };
  }
  const move = async (person, event, action, feedback = null) => {
    ({ version: event.version } = unwrap(
      `${action} ${event.slug}`,
      await person.db.rpc("transition_event", {
        p_id: event.id,
        p_version: event.version,
        p_action: action,
        p_feedback: feedback,
      }),
    ));
    return event;
  };
  const publish = async (host, event) => {
    const saved = await draft(host, event);
    await move(host, saved, "submit");
    return move(admin, saved, "publish");
  };
  /** One block of numbered seats, as the older editor made it. */
  const block =
    (host, [rows, columns]) =>
    async (id) => {
      const { data } = await host.db
        .from("event_ticket_categories")
        .select("id,name,price_minor")
        .eq("event_id", id);
      return {
        room: null,
        categories: data,
        sections: [
          {
            name: "Main",
            category: 0,
            level: "floor",
            beside: false,
            rows,
            columns,
            aisles: columns >= 10 ? [columns / 2] : [],
            accessible: ["A1"],
            blocked: [],
          },
        ],
      };
    };

  /** Two stands that face each other across the pitch, at two prices. */
  const stands = (host) => async (id) => ({
    room: "sports",
    categories: [
      ...(
        await host.db
          .from("event_ticket_categories")
          .select("id,name,price_minor")
          .eq("event_id", id)
      ).data,
      { id: null, name: "West stand seat", price_minor: 40_000 },
    ],
    sections: ["West A", "West B", "East A", "East B"].map((name, index) => ({
      name,
      category: index < 2 ? 1 : 0,
      level: "floor",
      beside: index % 2 === 1,
      rows: 10,
      columns: 12,
      aisles: [],
      accessible: index ? [] : ["A1", "A2"],
      blocked: [],
    })),
  });

  const now = Date.now();
  const at = (days, hour, minutes) => {
    const midnight =
      Math.floor((now + 6 * 3_600_000) / day) * day - 6 * 3_600_000;
    const start = midnight + days * day + hour * 3_600_000;
    return {
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + minutes * 60_000).toISOString(),
    };
  };
  /** @type {Record<string, { id: string; slug: string; version: number }>} */
  const events = {};
  for (const event of demoEvents(now)) {
    if (event.poster.art === undefined) continue;
    const host = event.host === "sports" ? people.sports : people.host;
    events[event.key] = await publish(host, {
      ...event,
      layout:
        event.key === "winter-shield"
          ? stands(host)
          : event.seats && block(host, event.seats),
    });
  }
  for (const [index, film] of films.entries())
    events[film.key] = await publish(people.host, {
      title: film.title,
      description: film.text,
      category: "movie",
      venue: [
        "Lantern Cinema",
        "Road 27, Dhanmondi",
        "Dhaka",
        `Hall ${index + 1}`,
      ],
      sessions: [0, 1, 2, 4, 7, 9].flatMap((offset) =>
        [14, 18, 21].map((hour) => at(film.opens + offset, hour, 120)),
      ),
      tickets: [["Standard seat", 450, 96]],
      layout: block(people.host, [8, 12]),
      poster: { art: film.art },
    });
  events["the-last-ferry"] = await publish(people.host, {
    title: "Two Storeys High",
    description:
      "A play in two acts about one night on a river crossing, with live music from the wings.",
    category: "other",
    venue: ["Meghna Hall", "Shahbagh", "Dhaka"],
    sessions: [at(3, 19, 120), at(4, 19, 120)],
    tickets: [["Stalls seat", 1200, 280]],
    layout: async (id) => ({
      room: "auditorium",
      categories: [
        ...(
          await people.host.db
            .from("event_ticket_categories")
            .select("id,name,price_minor")
            .eq("event_id", id)
        ).data,
        { id: null, name: "Balcony seat", price_minor: 70_000 },
      ],
      sections: [
        {
          name: "Stalls",
          category: 0,
          level: "floor",
          beside: false,
          rows: 14,
          columns: 20,
          aisles: [5, 15],
          accessible: ["A1", "A2", "A19", "A20"],
          blocked: ["N9", "N10", "N11", "N12"],
        },
        {
          name: "Balcony",
          category: 1,
          level: "balcony",
          beside: false,
          rows: 6,
          columns: 20,
          aisles: [10],
          accessible: [],
          blocked: [],
        },
      ],
    }),
    poster: { art: 4 },
  });
  events["supper-club"] = await publish(people.host, {
    title: "Supper Club Trio",
    description: "A jazz trio in a very small room. Four places.",
    category: "concert",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    sessions: [at(6, 20, 90)],
    tickets: [["Table place", 900, 4]],
    poster: { art: 5 },
  });

  // Two showtimes, an early-bird ticket whose sale has ended, one that comes
  // later, and at most four tickets for each customer.
  const evenings = [at(10, 18, 90), at(10, 20, 90)];
  events.sales = await publish(people.host, {
    title: "Courtyard Songs",
    description: "Two short concerts in one evening.",
    category: "concert",
    venue: ["Banyan Courtyard", "Lake Road, Gulshan", "Dhaka", "Hall 2"],
    sessions: evenings.slice(0, 1),
    tickets: [["Early bird", 250, 20]],
    lists: {
      customer_limit: 4,
      sessions: evenings,
      tickets: [
        {
          name: "Early bird",
          price_minor: 25_000,
          capacity: 20,
          sale_ends_at: at(-1, 20, 0).starts_at,
        },
        { name: "Regular", price_minor: 40_000, capacity: 80 },
        {
          name: "Late entry",
          price_minor: 50_000,
          capacity: 20,
          sale_starts_at: at(9, 12, 0).starts_at,
        },
      ],
    },
    poster: { art: 2 },
  });

  // Only for guests: one has accepted, one can still answer and one declined.
  events.private = await publish(people.host, {
    title: "Friends of the House",
    description: "New songs for people who have been here before.",
    category: "concert",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    // On the 8th day the room has a comedy night.
    sessions: [at(9, 20, 120)],
    tickets: [["Chair", 300, 30]],
    poster: { art: 3 },
    visibility: "private",
  });
  for (const [who, ticket_limit, action] of [
    ["customer", 4, "accept"],
    ["guest", 2, null],
    ["regular", 2, "decline"],
  ]) {
    const { invitation } = await people.host.api(
      `host/events/${events.private.id}/guests`,
      {
        email: accounts[who],
        ticket_limit,
        reply_by: at(7, 18, 0).starts_at,
      },
    );
    if (action)
      await people[who].api(`invitations/${invitation.id}`, { action });
  }

  // What only the host sees, one of each state.
  const sketch = (title, extra = {}) => ({
    title,
    description: "Local bands on a small stage by the river.",
    category: "concert",
    venue: ["Boat Club Lawn", "Ashulia Road", "Dhaka"],
    sessions: [at(20, 18, 180)],
    tickets: [["General admission", 400, 200]],
    ...extra,
  });
  events.draft = await draft(people.host, {
    ...sketch("Rooftop Rehearsal"),
    description: "",
    venue: ["", "", ""],
  });
  events.pending = await move(
    people.host,
    await draft(
      people.host,
      sketch("Riverside Sessions", { poster: { art: 0 } }),
    ),
    "submit",
  );
  events.pendingSports = await move(
    people.sports,
    await draft(
      people.sports,
      sketch("Dawn Badminton Open", {
        category: "sports",
        sessions: [at(20, 6, 180)],
        poster: { art: 1 },
      }),
    ),
    "submit",
  );
  events.returned = await move(
    people.host,
    await draft(
      people.host,
      sketch("Lantern Parade", { sessions: [at(21, 18, 180)] }),
    ),
    "submit",
  );
  await move(
    admin,
    events.returned,
    "request_changes",
    "Say which gate opens first, and add the street address.",
  );
  await people.host.api(`manage/events/${events["the-last-ferry"].id}/promos`, {
    id: null,
    version: null,
    campaign: {
      code: "FERRY10",
      kind: "percent",
      value: 10,
      starts_at: new Date(now - day).toISOString(),
      ends_at: new Date(now + 20 * day).toISOString(),
      minimum_subtotal_minor: 0,
      usage_limit: 100,
      per_customer_limit: 2,
      enabled: true,
    },
  });
  await apply(
    applicant,
    "Old Town Puppet Theatre",
    accounts.applicant,
    "We put on puppet shows for schools and families in Old Dhaka, about twice a month.",
  );

  // What customers have done.
  const availability = async (event, nth = 0) => {
    const { event: found } = await customer.api(`events/${event.slug}`);
    const sessions = [...found.sessions].sort((a, b) =>
      a.starts_at.localeCompare(b.starts_at),
    );
    return customer.api(`sessions/${sessions[nth].id}/availability`);
  };
  const hold = async (person, event, { seats = [], tickets = 0, nth = 0 }) => {
    const hall = await availability(event, nth);
    const { reservation } = await person.api("reservations", {
      session_id: hall.session_id,
      idempotency_key: randomUUID(),
      seat_ids: seats.map((name) => {
        const found = hall.seats.find((seat) =>
          [seat.label, `${seat.section} ${seat.label}`].includes(name),
        );
        return found.id;
      }),
      general_admission: tickets
        ? [
            {
              category_id: hall.categories.find(
                ({ kind }) => kind === "general_admission",
              ).id,
              quantity: tickets,
            },
          ]
        : [],
    });
    return reservation;
  };
  const pay = async (person, booking, method = "card_4242") => {
    const { attempt } = await person.api(
      `reservations/${booking.id}/payment-attempts`,
      {
        idempotency_key: randomUUID(),
        quote_version: booking.quote_version ?? 1,
        refund_policy_id: booking.refund_policy.id,
      },
    );
    await person.api(
      `reservations/${booking.id}/payment-attempts/${attempt.id}/pay`,
      { method },
    );
    return booking;
  };
  /** The site sends the money back at once. For a result that nobody is sure of,
      this asks the database, and then says so as the payment company would. */
  const refund = async (person, booking, count, uncertain = false) => {
    const path = `reservations/${booking.id}/care`;
    const { care } = await person.api(path);
    const chosen = care.options.filter((o) => o.eligible).slice(0, count);
    const change_id = care.schedule?.id ?? null;
    const amount_minor = chosen.reduce((sum, o) => sum + o.refund_minor, 0);
    const ticket_ids = chosen.map(({ id }) => id);
    if (!uncertain)
      return person.api(path, {
        action: "refund",
        idempotency_key: randomUUID(),
        ticket_ids,
        mode: care.mode,
        amount_minor,
        change_id,
      });
    const { id } = unwrap(
      "Ask for a refund",
      await person.db.rpc("request_refund", {
        p_booking: booking.id,
        p_key: randomUUID(),
        p_tickets: ticket_ids,
        p_mode: care.mode,
        p_amount: amount_minor,
        p_change: change_id,
      }),
    );
    unwrap(
      "Leave it uncertain",
      await service.rpc("record_refund_callback", {
        p_reference: randomUUID(),
        p_refund: id,
        p_amount: amount_minor,
        p_currency: "BDT",
        p_outcome: "uncertain",
      }),
    );
  };
  /** The host calls a session off or moves it. */
  const change = async (person, event, action, days, reason) => {
    const path = `host/events/${event.id}/operations`;
    const { operations } = await person.api(path);
    const [session] = [...operations.sessions].sort((a, b) =>
      a.starts_at.localeCompare(b.starts_at),
    );
    await person.api(path, {
      action,
      idempotency_key: randomUUID(),
      session_id: session.id,
      reason,
      new_start:
        action === "reschedule"
          ? new Date(Date.parse(session.starts_at) + days * day).toISOString()
          : null,
      expected: {
        [session.id]: {
          revision: session.revision,
          starts_at: session.starts_at,
          ends_at: session.ends_at,
        },
      },
    });
  };
  /** @type {Record<string, { id: string }>} */
  const bookings = {};
  bookings.theatre = await pay(
    customer,
    await hold(customer, events["the-last-ferry"], {
      seats: ["Stalls F9", "Stalls F10", "Balcony A10"],
    }),
  );
  bookings.film = await pay(
    customer,
    await hold(customer, events["last-ferry-to-barishal"], {
      seats: ["E6", "E7"],
    }),
  );
  bookings.kites = await pay(
    customer,
    await hold(customer, events["kite-day"], { tickets: 2 }),
  );
  for (const [key, seats] of [
    ["monsoon-static", ["C3", "C4", "C5", "F8", "F9"]],
    ["the-last-ferry", ["Stalls C8", "Stalls C9", "Stalls G4", "Balcony B3"]],
    ["last-ferry-to-barishal", ["D5", "D6", "D7", "D8", "G2", "G3"]],
    ["five-a-side-final", ["A1", "A2", "B6"]],
  ]) {
    const paid = await pay(guest, await hold(guest, events[key], { seats }));
    if (key === "the-last-ferry") bookings.play = paid;
  }
  // Two tickets on their way to somebody else: one has arrived, and one waits.
  const offer = async (from, to, booking, label) => {
    const { tickets } = await from.api(`reservations/${booking.id}/tickets`);
    const ticket = tickets.find((one) => one.label === label);
    const { transfer } = await from.api(`tickets/${ticket.id}/transfer`, {
      email: accounts[to],
    });
    return { id: transfer.id, ticket_id: ticket.id };
  };
  /** @type {Record<string, { id: string; ticket_id: string }>} */
  const offers = {};
  offers.accepted = await offer(
    customer,
    "guest",
    bookings.theatre,
    "Balcony A10",
  );
  await guest.api(`transfers/${offers.accepted.id}`, { action: "accept" });
  offers.waiting = await offer(customer, "guest", bookings.film, "Main E7");
  // Nothing left in the small room, so the customer waits for a place.
  bookings.full = await pay(
    guest,
    await hold(guest, events["supper-club"], { tickets: 4 }),
  );
  const club = await availability(events["supper-club"]);
  await customer.api("waitlist", {
    action: "join",
    session_id: club.session_id,
    category_id: club.categories[0].id,
    quantity: 1,
  });
  await refund(customer, bookings.kites, 1);
  bookings.fair = await pay(
    guest,
    await hold(guest, events["kite-day"], { tickets: 3 }),
  );
  await refund(guest, bookings.fair, 1, true);
  bookings.moved = await pay(
    customer,
    await hold(customer, events["strings-after-dark"], { seats: ["B5", "B6"] }),
  );
  await change(
    people.host,
    events["strings-after-dark"],
    "reschedule",
    3,
    "The hall needs a repair to its roof that week.",
  );
  bookings.off = await pay(
    customer,
    await hold(customer, events["tape-ball-cup"], { tickets: 2 }),
  );
  await change(
    people.sports,
    events["tape-ball-cup"],
    "cancel",
    0,
    "The ground is flooded.",
  );
  // The month before: somebody who buys often, twice with the promo code.
  const moveSale = async (booking, days) => {
    const moved = await fetch(`${standIn}/stand-in/move-sale`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ booking: booking.id, days }),
    });
    if (!moved.ok) throw new Error(`Move a sale: ${moved.status}`);
  };
  const past = async (days, event, seats, code) => {
    let booking = await hold(regular, events[event], { seats });
    if (code)
      ({ reservation: booking } = await regular.api(
        `reservations/${booking.id}/promo`,
        { code },
      ));
    await pay(regular, booking);
    await moveSale(booking, days);
    return booking;
  };
  const theatre = "the-last-ferry";
  bookings.early = await past(
    26,
    theatre,
    ["Stalls J5", "Stalls J6", "Stalls J7"],
    "FERRY10",
  );
  await past(19, theatre, ["Balcony C4", "Balcony C5"]);
  await past(
    12,
    theatre,
    ["Stalls K10", "Stalls K11", "Stalls K12"],
    "FERRY10",
  );
  await past(12, "monsoon-static", ["B3", "B4"]);
  await past(5, theatre, [
    "Stalls L8",
    "Stalls L9",
    "Balcony D6",
    "Balcony D7",
  ]);
  await past(3, "last-ferry-to-barishal", ["F2", "F3"]);
  // Paid back today for a sale of 26 days ago.
  await refund(regular, bookings.early, 1);
  // The doors are open early for four people.
  for (const [person, booking] of [
    [regular, bookings.early],
    [guest, bookings.play],
  ]) {
    const { tickets } = await person.api(`reservations/${booking.id}/tickets`);
    for (const { code } of tickets
      .filter(({ status }) => status === "valid")
      .slice(0, 2))
      await people.host.api("admission/check-in", {
        event_id: events[theatre].id,
        session_id: booking.session_id,
        code,
      });
  }
  // An evening that is over. Nusrat gave Arif one of two tickets, and both went.
  // Bela has a ticket too and stayed at home.
  events.over = await publish(people.host, {
    title: "Courtyard Unplugged",
    description:
      "Songs without a stage, in a courtyard with string lights. Bring a cushion.",
    category: "concert",
    venue: ["Banyan Courtyard", "Lake Road, Gulshan", "Dhaka"],
    sessions: [at(2, 19, 120)],
    tickets: [["Cushion", 500, 60]],
    poster: { art: 1 },
  });
  const { visitor } = people;
  for (const [person, tickets, days] of [
    [customer, 2, 9],
    [applicant, 1, 8],
    [visitor, 1, 8],
    [people.sports, 1, 6],
    [regular, 1, 4],
  ]) {
    const booking = await pay(
      person,
      await hold(person, events.over, { tickets }),
    );
    await moveSale(booking, days);
    if (person === regular) continue;
    const bought = await person.api(`reservations/${booking.id}/tickets`);
    const codes = bought.tickets.map(({ code }) => code);
    if (person === customer) {
      const passed = await customer.api(
        `tickets/${bought.tickets[1].id}/transfer`,
        { email: accounts.guest },
      );
      await guest.api(`transfers/${passed.transfer.id}`, { action: "accept" });
      const { tickets: given } = await guest.api("transfers");
      codes[1] = given.find(({ id }) => id === bought.tickets[1].id).code;
    }
    for (const code of codes)
      await people.host.api("admission/check-in", {
        event_id: events.over.id,
        session_id: booking.session_id,
        code,
      });
  }
  // The real site can only wait. It is the next day now.
  const ended = await fetch(`${standIn}/stand-in/end-event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event_id: events.over.id, days: 1 }),
  });
  if (!ended.ok) throw new Error(`End an event: ${ended.status}`);
  // Its money can be paid now. The first request was rejected, one waits.
  await people.host.api("host/payout-account", {
    kind: "bank",
    holder: names.host,
    provider: "City Bank",
    last4: "4821",
  });
  const { earnings } = await people.host.api("host/earnings");
  const { amount_minor } = earnings.parts.payable;
  const { payout } = await people.host.api("host/payouts", { amount_minor });
  await admin.api(`admin/settlements/${payout.id}`, {
    action: "reject",
    note: "The account name is not the one of the organizer.",
  });
  const again = await people.host.api("host/payouts", { amount_minor });
  const payouts = { rejected: payout, requested: again.payout };
  // Nusrat has not written yet. One review is reported and one is hidden.
  const write = async (person, stars, body) => {
    const { review } = await person.api("me/reviews", {
      event_id: events.over.id,
      stars,
      body,
    });
    return review;
  };
  const advert = await write(
    people.sports,
    1,
    "Do not bother. Come to our five-a-side final instead, tickets from BDT 300!",
  );
  await write(
    applicant,
    4,
    "Lovely songs and a kind crowd. It was hard to hear at the back near the road.",
  );
  const rude = await write(
    visitor,
    2,
    "The man at the gate is an idiot. The music was all right.",
  );
  await write(
    guest,
    5,
    "আমার এক বন্ধু টিকিটটা দিয়েছিল। খোলা আকাশের নিচে গান, দারুণ একটা সন্ধ্যা!",
  );
  await regular.api(`reviews/${advert.id}/report`, {
    reason: "spam",
    note: "",
  });
  const { cases } = await admin.api("admin/reviews?list=waiting");
  await admin.api(`admin/reviews/${advert.id}`, {
    version: cases[0].version,
    action: "hide",
    note: "This is an advertisement for another event.",
  });
  await people.host.api(`reviews/${rude.id}/report`, {
    reason: "offensive",
    note: "Our volunteer at the gate has read this.",
  });
  // One complaint waits for the host, one for an administrator, and one is closed.
  const complain = async (person, booking, topic, body) =>
    (await person.api(`reservations/${booking.id}/complaints`, { topic, body }))
      .complaint.id;
  const passOn = async (person, id, answer) => {
    await people.host.api(`host/complaints/${id}`, { body: answer });
    await person.api(`complaints/${id}`, { action: "pass_on" });
  };
  await complain(
    customer,
    bookings.theatre,
    "event",
    "The website says 19:00 and the poster says 19:30. Which one is right?",
  );
  await passOn(
    guest,
    await complain(
      guest,
      bookings.play,
      "tickets",
      "Two of my seats are in another row than the map shows.",
    ),
    "The rows are right. We cannot change your seats.",
  );
  const closed = await complain(
    guest,
    bookings.full,
    "other",
    "I asked for a table for four, and we get two tables.",
  );
  await passOn(guest, closed, "The tables are given out at the door.");
  await admin.api(`admin/complaints/${closed}`, {
    outcome: "rejected",
    note: "The page of the event says that tables are given out at the door.",
  });
  // What the assistant answers from, on a site that has a key for it.
  for (const [kind, title, body] of [
    [
      "faq",
      "Can I come late?",
      "Latecomers wait in the foyer and are let in at the interval.",
    ],
    [
      "rule",
      "Photos and phones",
      "No photos and no recording during the play. Phones stay silent.",
    ],
    [
      "guideline",
      "Getting there",
      "There is no car park. The hall is a short walk from the ferry terminal.",
    ],
  ])
    unwrap(
      title,
      await people.host.db.rpc("save_knowledge", {
        p_event: events["the-last-ferry"].id,
        p_id: null,
        p_kind: kind,
        p_title: title,
        p_body: body,
        p_published: true,
      }),
    );
  /** The same work that npm run worker:post-purchase does. */
  const work = async () => {
    for (const name of ["run_waitlist_sweep", "deliver_notices"])
      unwrap(name, await service.rpc(name, { p_limit: 50 }));
  };
  await work();
  // The last thing: a hold runs out ten minutes after this.
  bookings.hold = await hold(customer, events["monsoon-static"], {
    seats: ["D5", "D6"],
  });
  return { events, bookings, offers, payouts, people, work };
}
