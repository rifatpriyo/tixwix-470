import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roomFor } from "@/lib/hall/layout";
import type { Inventory } from "@/lib/reservations";

// Real PostgreSQL engine (WASM) with one connection, and a scaffold in place of
// Supabase Auth and Storage. Buyers who race each other are in tests/native.
const latest = "20261223090000_seating_sections.sql";
const files = readdirSync("supabase/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort();
type Section = Record<string, unknown>;
type Layout = {
  room?: string | null;
  categories: { id?: string | null; name: string; price_minor: unknown }[];
  sections: Section[];
};
type Document = {
  version: number;
  room: string | null;
  preview: string;
  locked: boolean;
  categories: {
    id: string;
    name: string;
    price_minor: number;
    kind: string;
    capacity: number;
  }[];
  sections: (Section & { name: string; accessible: string[] })[];
};
type Made = {
  id: string;
  version: number;
  session: string;
  later: string;
  category: string;
};

/** One database with a host, another host, an administrator and customers. */
async function open(upTo = latest) {
  const db = new PGlite();
  const people = {
    host: randomUUID(),
    rival: randomUUID(),
    admin: randomUUID(),
    ana: randomUUID(),
    ben: randomUUID(),
    cam: randomUUID(),
  };
  await db.exec(readFileSync("tests/support/reservation-fixture.sql", "utf8"));
  const apply = async (file: string) =>
    db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const file of files) if (file <= upTo) await apply(file);
  for (const id of Object.values(people))
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [id],
    );
  await db.query(
    "insert into public.user_roles(user_id,role) values($1,'admin'),($2,'host'),($3,'host')",
    [people.admin, people.host, people.rival],
  );
  // The approval workflow has its own tests; events only need the rows.
  for (const id of [people.host, people.rival]) {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.host_applications(applicant_id,organizer_name,contact_email,contact_phone,description,status,reviewed_at) values($1,'Organizer','host@example.com','+8801712345678','We organize community concerts and cultural events.','approved',now()) returning id",
      [id],
    );
    await db.query(
      "insert into public.host_profiles(user_id,application_id,organizer_name,contact_email,contact_phone,description) values($1,$2,'Organizer','host@example.com','+8801712345678','Community events')",
      [id, rows[0].id],
    );
  }

  const as = <T>(
    user: string | null,
    sql: string,
    values: unknown[],
    role = user ? "authenticated" : "anon",
  ) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user ?? "",
      ]);
      return (await tx.query<T>(sql, values)).rows;
    });
  const call = async <T>(
    user: string | null,
    name: string,
    values: unknown[],
    role?: string,
  ) =>
    (
      await as<{ result: T }>(
        user,
        `select to_jsonb(public.${name}(${values.map((_, i) => `$${i + 1}`)})) result`,
        values,
        role,
      )
    )[0].result;
  const all = async <T>(sql: string, values: unknown[] = []) =>
    (await db.query<T>(sql, values)).rows;

  const details = (more: object = {}) => ({
    title: `Night ${randomUUID().slice(0, 8)}`,
    description: "Two storeys of seats.",
    category: "other",
    venue_name: "Grand Hall",
    address: "1 Road",
    city: "Dhaka",
    starts_at: "2099-12-20T19:00:00+06:00",
    ends_at: "2099-12-20T21:00:00+06:00",
    ticket_name: "Stalls seat",
    price_minor: 80000,
    capacity: 100,
    ...more,
  });
  /** A draft with a second session. */
  async function draft(more: object = {}): Promise<Made> {
    const event = await call<{ id: string; version: number }>(
      people.host,
      "save_event",
      [null, null, details(more)],
    );
    const [later] = await all<{ id: string }>(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-12-21T19:00:00+06:00','2099-12-21T21:00:00+06:00') returning id",
      [event.id],
    );
    const sessions = await all<{ id: string }>(
      "select id from public.event_sessions where event_id=$1 and id<>$2",
      [event.id, later.id],
    );
    const [category] = await all<{ id: string }>(
      "select id from public.event_ticket_categories where event_id=$1",
      [event.id],
    );
    return {
      id: event.id,
      version: event.version,
      session: sessions[0].id,
      later: later.id,
      category: category.id,
    };
  }
  const lay = (
    event: Made,
    layout: unknown,
    user: string | null = people.host,
    version = event.version,
  ) => call<Document>(user, "save_seating", [event.id, version, layout]);
  async function publish(event: Made) {
    const step = async (user: string, action: string) => {
      const { version } = (
        await all<{ version: number }>(
          "select version from public.events where id=$1",
          [event.id],
        )
      )[0];
      await call(user, "transition_event", [event.id, version, action, null]);
    };
    await step(people.host, "submit");
    await step(people.admin, "publish");
  }
  const look = (session: string) =>
    call<Inventory>(null, "session_availability", [session]);
  const hold = (
    user: string,
    session: string,
    seats: string[],
    ga: object[] = [],
  ) =>
    call<{
      id: string;
      quote_version: number;
      refund_policy: { id: string };
      total_minor: number;
      items: { label: string; seat_id: string }[];
    }>(user, "create_reservation", [
      session,
      randomUUID(),
      seats,
      JSON.stringify(ga),
    ]);
  async function pay(user: string, booking: Awaited<ReturnType<typeof hold>>) {
    const attempt = await call<{ id: string; amount_minor: number }>(
      user,
      "begin_demo_payment",
      [
        booking.id,
        randomUUID(),
        booking.quote_version,
        booking.refund_policy.id,
      ],
    );
    await call(
      null,
      "record_demo_callback",
      [
        randomUUID(),
        attempt.id,
        booking.id,
        attempt.amount_minor,
        "BDT",
        "succeeded",
      ],
      "service_role",
    );
    return call<{ code: string; label: string }[]>(user, "booking_tickets", [
      booking.id,
    ]);
  }
  return {
    db,
    people,
    apply,
    as,
    call,
    all,
    details,
    draft,
    lay,
    publish,
    look,
    hold,
    pay,
  };
}
type World = Awaited<ReturnType<typeof open>>;

/** 14 rows of 20 on the floor and 6 rows of 20 on the balcony: 400 seats. */
const theatre = (event: Made): Layout => ({
  room: "auditorium",
  categories: [
    { id: event.category, name: "Stalls seat", price_minor: 80000 },
    { name: "Balcony seat", price_minor: 50000 },
  ],
  sections: [
    {
      name: "Stalls",
      category: 0,
      level: "floor",
      rows: 14,
      columns: 20,
      aisles: [15, 5],
      accessible: ["A1", "A2"],
      blocked: ["N20"],
    },
    {
      name: "Balcony",
      category: 1,
      level: "balcony",
      rows: 6,
      columns: 20,
      aisles: [10],
    },
  ],
});
/** Small halls for the rules: every section has one row. */
const strips = (
  event: Made,
  ...sections: [name: string, columns: number, more?: object][]
): Layout => ({
  categories: [{ id: event.category, name: "Seat", price_minor: 10000 }],
  sections: sections.map(([name, columns, more]) => ({
    name,
    category: 0,
    rows: 1,
    columns,
    ...more,
  })),
});
const seat = (inventory: Inventory, section: string, label: string) =>
  inventory.seats.find((s) => s.section === section && s.label === label)!;
const code = (code: string) => expect.objectContaining({ code });

describe("halls with sections on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await open();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  it("saves a 400 seat theatre, and its capacity comes from the layout", async () => {
    const event = await w.draft();
    await w.all(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Standing',20000,30)",
      [event.id],
    );
    const saved = await w.lay(event, theatre(event));
    expect(saved).toMatchObject({
      version: event.version + 1,
      room: "auditorium",
      locked: false,
      sections: [
        {
          name: "Stalls",
          category_id: event.category,
          level: "floor",
          beside: false,
          rows: 14,
          columns: 20,
          aisles: [5, 15],
          accessible: ["A1", "A2"],
          blocked: ["N20"],
        },
        { name: "Balcony", level: "balcony", rows: 6, blocked: [] },
      ],
    });
    const seen = (name: string) =>
      saved.categories.find((c) => c.name === name);
    expect(seen("Stalls seat")).toMatchObject({
      id: event.category,
      kind: "numbered",
      capacity: 279,
    });
    expect(seen("Balcony seat")).toMatchObject({
      kind: "numbered",
      price_minor: 50000,
      capacity: 120,
    });
    expect(seen("Standing")).toMatchObject({
      kind: "general_admission",
      capacity: 30,
    });
    // The host and an administrator read the same; nobody else reads anything.
    for (const user of [w.people.host, w.people.admin])
      expect(await w.call(user, "seating_layout", [event.id])).toEqual(saved);
    for (const user of [w.people.rival, w.people.ana, null])
      await expect(w.call(user, "seating_layout", [event.id])).rejects.toEqual(
        code("42501"),
      );

    await w.publish(event);
    const inventory = await w.look(event.session);
    expect(inventory.preview).toBe("auditorium");
    expect(inventory.sections).toEqual([
      { name: "Stalls", level: "floor", beside: false, aisles: [5, 15] },
      { name: "Balcony", level: "balcony", beside: false, aisles: [10] },
    ]);
    expect(inventory.seats).toHaveLength(400);
    expect(inventory.seats[280]).toMatchObject({
      section: "Balcony",
      label: "A1",
      level: "balcony",
    });
    expect(seat(inventory, "Stalls", "A1").accessible).toBe(true);
    // Fields that say nothing are left out.
    expect(seat(inventory, "Stalls", "B1")).not.toHaveProperty("blocked");
    expect(seat(inventory, "Stalls", "B1")).not.toHaveProperty("level");
    expect(seat(inventory, "Stalls", "N20")).toMatchObject({
      blocked: true,
      available: false,
    });
  });

  it("keeps the event editor's category first, and its capacity right", async () => {
    const event = await w.draft();
    await w.lay(event, {
      ...theatre(event),
      categories: [
        // Their order in the layout does not decide it.
        { name: "Balcony seat", price_minor: 50000 },
        { id: event.category, name: "Stalls seat", price_minor: 80000 },
      ],
    });
    // The form was filled in before the hall changed.
    await w.call(w.people.host, "save_event", [
      event.id,
      event.version + 1,
      w.details({ ticket_name: "Front of house", capacity: 24 }),
    ]);
    const [{ tickets }] = await w.as<{ tickets: { name: string }[] }>(
      w.people.host,
      "select tickets from public.event_details where id=$1",
      [event.id],
    );
    expect(tickets).toMatchObject([
      { id: event.category, name: "Front of house", capacity: 120 },
      { name: "Balcony seat", capacity: 279 },
    ]);
  });

  it("sends a published event back to draft and writes that down", async () => {
    const event = await w.draft();
    await w.publish(event);
    const [{ version }] = await w.all<{ version: number }>(
      "select version from public.events where id=$1",
      [event.id],
    );
    await w.lay(event, theatre(event), w.people.host, version);
    expect(
      await w.all("select status, version from public.events where id=$1", [
        event.id,
      ]),
    ).toEqual([{ status: "draft", version: version + 1 }]);
    expect(
      await w.all(
        "select previous_status, new_status, actor_id from public.event_reviews where event_id=$1 order by created_at desc limit 1",
        [event.id],
      ),
    ).toEqual([
      {
        previous_status: "published",
        new_status: "draft",
        actor_id: w.people.host,
      },
    ]);
  });

  it("lets only the approved owner of the newest version save", async () => {
    const event = await w.draft();
    const { ana, admin, rival, host } = w.people;
    for (const user of [ana, admin, rival, null])
      await expect(w.lay(event, theatre(event), user)).rejects.toEqual(
        code("42501"),
      );
    await expect(
      w.lay(event, theatre(event), host, event.version + 1),
    ).rejects.toEqual(code("PT409"));
    await w.call(host, "transition_event", [
      event.id,
      event.version,
      "submit",
      null,
    ]);
    await expect(
      w.lay(event, theatre(event), host, event.version + 1),
    ).rejects.toEqual(code("PT409"));
    expect(
      await w.all("select 1 from public.event_seats where event_id=$1", [
        event.id,
      ]),
    ).toEqual([]);
  });

  it("refuses what cannot be a hall, and then changes nothing", async () => {
    const event = await w.draft();
    const other = await w.draft();
    await w.lay(event, strips(event, ["Old", 4]));
    const newer = { ...event, version: event.version + 1 };
    const before = await w.call(w.people.host, "seating_layout", [event.id]);
    const base = theatre(event);
    const [stalls, balcony] = base.sections;
    const [first, second] = base.categories;
    const wrong: Record<string, unknown> = {
      nothing: null,
      "a list": [],
      "no sections": { ...base, sections: [] },
      "no prices": { ...base, categories: [] },
      "nine sections": {
        ...base,
        sections: Array.from({ length: 9 }, (_, i) => ({
          ...stalls,
          name: `S${i}`,
          rows: 1,
          accessible: [],
          blocked: [],
        })),
      },
      "an unknown room": { ...base, room: "garage" },
      "601 seats or more": {
        ...base,
        sections: [{ ...stalls, rows: 25 }, balcony],
      },
      "27 rows": { ...base, sections: [{ ...stalls, rows: 27, columns: 2 }] },
      "41 seats in a row": {
        ...base,
        sections: [{ ...stalls, rows: 1, columns: 41 }],
      },
      "49 seats across": {
        ...base,
        sections: [
          { ...stalls, rows: 1, columns: 25, accessible: [], blocked: [] },
          { ...stalls, name: "B", beside: true, rows: 1, columns: 24 },
        ],
      },
      "31 rows deep": {
        ...base,
        sections: [
          { ...stalls, rows: 26, columns: 2, aisles: [], blocked: [] },
          { ...stalls, name: "B", rows: 5, columns: 2, aisles: [] },
        ],
      },
      "13 balcony rows": {
        ...base,
        sections: [stalls, { ...balcony, rows: 13 }],
      },
      "half a row": { ...base, sections: [{ ...stalls, rows: 2.5 }] },
      "a number in quotes": { ...base, sections: [{ ...stalls, rows: "2" }] },
      "a balcony alone": { ...base, sections: [balcony] },
      "a balcony before the floor": { ...base, sections: [balcony, stalls] },
      "a balcony beside the floor": {
        ...base,
        sections: [stalls, { ...balcony, beside: true }],
      },
      "a section without a name": {
        ...base,
        sections: [{ ...stalls, name: " " }, balcony],
      },
      "one name twice": {
        ...base,
        sections: [stalls, { ...balcony, name: "STALLS " }],
      },
      "an aisle after the last seat": {
        ...base,
        sections: [{ ...stalls, aisles: [20] }, balcony],
      },
      "a marked seat outside": {
        ...base,
        sections: [{ ...stalls, blocked: ["O1"] }, balcony],
      },
      "a mark that is no seat": {
        ...base,
        sections: [{ ...stalls, accessible: ["A01"] }, balcony],
      },
      "a mark that is nothing": {
        ...base,
        sections: [{ ...stalls, accessible: [null] }, balcony],
      },
      "a price nobody pays": { ...base, sections: [stalls] },
      "only blocked seats": {
        ...base,
        sections: [
          stalls,
          {
            ...balcony,
            rows: 1,
            columns: 2,
            aisles: [],
            blocked: ["A1", "A2"],
          },
        ],
      },
      "a price below zero": {
        ...base,
        categories: [{ ...first, price_minor: -1 }, second],
      },
      "a price in parts of a paisa": {
        ...base,
        categories: [{ ...first, price_minor: 10.5 }, second],
      },
      "no price": {
        ...base,
        categories: [{ ...first, price_minor: null }, second],
      },
      "another event's category": {
        ...base,
        categories: [first, { ...second, id: other.category }],
      },
      "one category twice": {
        ...base,
        categories: [first, { ...second, id: event.category }],
      },
      "a price that is not there": {
        ...base,
        sections: [stalls, { ...balcony, category: 2 }],
      },
    };
    for (const [name, layout] of Object.entries(wrong))
      await expect(w.lay(newer, layout), name).rejects.toEqual(code("22023"));
    expect(await w.call(w.people.host, "seating_layout", [event.id])).toEqual(
      before,
    );
    // The limits themselves are allowed: 600 seats, 30 rows deep, 40 in a row.
    const full = await w.lay(newer, {
      ...base,
      sections: [
        { name: "Front", category: 0, rows: 20, columns: 20 },
        { name: "Rear", category: 1, rows: 10, columns: 8 },
        { name: "Side", category: 1, rows: 3, columns: 40, beside: true },
      ],
    });
    expect(full.categories.map((c) => c.capacity)).toEqual([400, 200]);
  });

  it("does not replace a hall that somebody has held a seat in", async () => {
    const event = await w.draft();
    await w.lay(event, theatre(event));
    await w.publish(event);
    const { seats } = await w.look(event.session);
    const booking = await w.hold(w.people.ana, event.session, [seats[300].id]);
    await w.call(w.people.ana, "reservation", [booking.id, true]);
    const [{ version }] = await w.all<{ version: number }>(
      "select version from public.events where id=$1",
      [event.id],
    );
    expect(
      await w.call<Document>(w.people.host, "seating_layout", [event.id]),
    ).toMatchObject({ locked: true });
    await expect(
      w.lay(event, theatre(event), w.people.host, version),
    ).rejects.toMatchObject({
      code: "PT409",
      message: "Layout has reservation history and cannot be replaced",
    });
    // Nor one where the booked category is general admission so far.
    const standing = await w.draft({ capacity: 5 });
    await w.publish(standing);
    await w.hold(
      w.people.ana,
      standing.session,
      [],
      [{ category_id: standing.category, quantity: 1 }],
    );
    await expect(
      w.lay(standing, theatre(standing), w.people.host, 3),
    ).rejects.toEqual(code("PT409"));
  });

  it("removes prices that only the old hall used", async () => {
    const event = await w.draft();
    await w.lay(event, theatre(event));
    const smaller = await w.lay(
      event,
      strips(event, ["Stalls", 5]),
      w.people.host,
      event.version + 1,
    );
    expect(smaller.categories).toMatchObject([
      { id: event.category, name: "Seat", capacity: 5 },
    ]);
    await expect(
      w.lay(
        event,
        {
          ...strips(event, ["Stalls", 5]),
          categories: [{ name: "Seat", price_minor: 1 }],
        },
        w.people.host,
        event.version + 2,
      ),
    ).resolves.toMatchObject({ categories: [{ name: "Seat", capacity: 5 }] });
  });

  it("never sells a blocked seat", async () => {
    const event = await w.draft();
    await w.lay(
      event,
      strips(event, ["Main", 3, { blocked: ["A2"], accessible: ["A2", "A3"] }]),
    );
    await w.publish(event);
    const inventory = await w.look(event.session);
    const [a1, a2, a3] = inventory.seats;
    expect(inventory.seats.map((s) => s.available)).toEqual([
      true,
      false,
      true,
    ]);
    await expect(
      w.hold(w.people.ana, event.session, [a1.id, a2.id]),
    ).rejects.toEqual(code("22023"));
    const booking = await w.hold(w.people.ana, event.session, [a1.id, a3.id]);
    // Not even by a function that forgets to look.
    await expect(
      w.all(
        "insert into public.booking_items(booking_id,category_id,seat_id,label,category_name,quantity,unit_price_minor) values($1,$2,$3,'Main A2','Seat',1,0)",
        [booking.id, event.category, a2.id],
      ),
    ).rejects.toEqual(code("PT409"));
    // With both others gone the event is sold out, whatever A2 looks like.
    await w.hold(w.people.ana, event.later, [a1.id, a3.id]);
    const [{ booking: state }] = await w.as<{ booking: string }>(
      null,
      "select private.event_booking($1) booking",
      [event.id],
    );
    expect(state).toBe("sold_out");
    await expect(
      w.call(w.people.ben, "join_waitlist", [event.session, event.category, 3]),
    ).rejects.toMatchObject({ message: expect.stringContaining("exceeds") });
  });

  it("sells the same label in two sections, and names both", async () => {
    const event = await w.draft();
    await w.lay(event, theatre(event));
    await w.publish(event);
    const inventory = await w.look(event.session);
    const [below, above] = ["Stalls", "Balcony"].map((name) =>
      seat(inventory, name, "B7"),
    );
    const booking = await w.hold(w.people.ana, event.session, [
      below.id,
      above.id,
    ]);
    expect(booking.total_minor).toBe(130000);
    expect(booking.items.map((item) => item.label)).toEqual([
      "Balcony B7",
      "Stalls B7",
    ]);
    await expect(
      w.hold(w.people.ben, event.session, [above.id]),
    ).rejects.toEqual(code("PT409"));
    await w.hold(w.people.ben, event.later, [above.id]);

    // The door learns where to send each person.
    const tickets = await w.pay(w.people.ana, booking);
    const { ana, host } = w.people;
    const check = (code: string, session = event.session, user = host) =>
      w.call(user, "check_in_ticket", [event.id, session, code]);
    const upstairs = tickets.find((t) => t.label === "Balcony B7")!;
    expect(await check(upstairs.code, event.later)).toEqual({
      status: "wrong_session",
    });
    expect(await check(upstairs.code)).toEqual({
      status: "accepted",
      checked_in_at: expect.any(String),
      label: "Balcony B7",
      category_name: "Balcony seat",
    });
    expect(await check(upstairs.code)).toMatchObject({
      status: "already_checked_in",
      label: "Balcony B7",
    });
    await expect(check(upstairs.code, event.session, ana)).rejects.toEqual(
      code("42501"),
    );
  });

  it("offers a waiting group seats in one section, accessible seats last", async () => {
    const event = await w.draft();
    // One price in three places.
    await w.lay(
      event,
      strips(
        event,
        ["Left", 2],
        ["Right", 4, { beside: true, accessible: ["A1", "A4"] }],
        ["Balcony", 3, { level: "balcony" }],
      ),
    );
    await w.publish(event);
    const { ana, ben, cam } = w.people;
    const { seats } = await w.look(event.session);
    const at = (section: string, ...labels: string[]) =>
      labels.map(
        (label) =>
          seats.find((s) => s.section === section && s.label === label)!.id,
      );
    const left = await w.hold(ana, event.session, at("Left", "A1"));
    const right = await w.hold(ana, event.session, at("Right", "A1", "A2"));
    await w.hold(
      ana,
      event.session,
      at("Left", "A2").concat(
        at("Right", "A3", "A4"),
        at("Balcony", "A1", "A2", "A3"),
      ),
    );
    const join = (user: string, quantity: number) =>
      w.call<{ id: string }>(user, "join_waitlist", [
        event.session,
        event.category,
        quantity,
      ]);
    // No section has five seats, so nobody could ever get five in one place.
    await expect(join(cam, 5)).rejects.toMatchObject({
      message: expect.stringContaining("exceeds"),
    });
    const group = await join(ben, 2);
    const single = await join(cam, 1);
    const entry = async (user: string, id: string) =>
      (await w.call<{ state: string }[]>(user, "list_waitlist", [1, id]))[0];
    /** What the person was offered, once they say yes. */
    const labels = async (user: string, id: string) => {
      const { booking_id } = await w.call<{ booking_id: string }>(
        user,
        "respond_to_waitlist",
        [id, "accept"],
      );
      const { items } = await w.call<{ items: { label: string }[] }>(
        user,
        "reservation",
        [booking_id, false],
      );
      return items.map((item) => item.label);
    };
    // One seat is free: not enough for two, and enough for the next person.
    await w.call(ana, "reservation", [left.id, true]);
    expect((await entry(ben, group.id)).state).toBe("queued");
    expect(await labels(cam, single.id)).toEqual(["Left A1"]);
    // Two on the right, one of them accessible: still the only pair.
    await w.call(ana, "reservation", [right.id, true]);
    expect(await labels(ben, group.id)).toEqual(["Right A1", "Right A2"]);

    // An accessible seat stays free while there is another.
    const again = await w.draft();
    await w.lay(again, strips(again, ["Main", 3, { accessible: ["A1"] }]));
    await w.publish(again);
    const row = (await w.look(again.session)).seats.map((s) => s.id);
    const held = await w.hold(ana, again.session, row);
    const [one, two] = [
      await w.call<{ id: string }>(ben, "join_waitlist", [
        again.session,
        again.category,
        1,
      ]),
      await w.call<{ id: string }>(cam, "join_waitlist", [
        again.session,
        again.category,
        1,
      ]),
    ];
    await w.call(ana, "reservation", [held.id, true]);
    expect(await labels(ben, one.id)).toEqual(["Main A2"]);
    expect(await labels(cam, two.id)).toEqual(["Main A3"]);
  });

  it("says no when seats are free but not in one section", async () => {
    const event = await w.draft();
    await w.lay(
      event,
      strips(event, ["Left", 2], ["Right", 2, { beside: true }]),
    );
    await w.publish(event);
    const { seats } = await w.look(event.session);
    await w.hold(w.people.ana, event.session, [seats[0].id, seats[2].id]);
    // Two are free, one on each side. Waiting for two together makes sense.
    await expect(
      w.call(w.people.ben, "join_waitlist", [event.session, event.category, 1]),
    ).rejects.toMatchObject({ message: expect.stringContaining("available") });
    await expect(
      w.call(w.people.ben, "join_waitlist", [event.session, event.category, 2]),
    ).resolves.toMatchObject({ state: "queued" });
  });

  it("chooses the room from the category until the host does", async () => {
    for (const category of ["concert", "movie", "comedy", "sports", "other"]) {
      const event = await w.draft({ category });
      expect(
        await w.lay(event, strips(event, ["Main", 2])),
        category,
      ).toMatchObject({ room: null, preview: roomFor(category) });
    }
    const event = await w.draft({ category: "comedy" });
    expect(
      await w.lay(event, { ...strips(event, ["Main", 2]), room: "cinema" }),
    ).toMatchObject({ room: "cinema", preview: "cinema" });
    // The old function leaves the choice alone, and still replaces one hall.
    await w.call(w.people.host, "assign_seating", [
      event.id,
      event.version + 1,
      event.category,
      1,
      2,
    ]);
    expect(
      await w.call<Document>(w.people.host, "seating_layout", [event.id]),
    ).toMatchObject({
      room: "cinema",
      sections: [{ name: "Main", rows: 1, columns: 2, aisles: null }],
    });
    // It has never replaced seats of another category.
    const large = await w.draft();
    await w.lay(large, theatre(large));
    await expect(
      w.call(w.people.host, "assign_seating", [
        large.id,
        large.version + 1,
        large.category,
        1,
        2,
      ]),
    ).rejects.toMatchObject({
      message: "This event already has a mapped category",
    });
  });

  it("opens two functions, and only to people who are signed in", async () => {
    const functions = await w.all<Record<string, unknown>>(
      `select n.nspname || '.' || p.proname as name, p.proconfig as config, p.prosecdef as definer,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as signed_in,
        has_function_privilege('service_role', p.oid, 'execute') as service
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.proname in ('room_of','layout_number','layout_labels','layout_capacity','seating_document',
        'refuse_blocked_seat','taken_seats','most_free_seats','seating_layout','save_seating') order by name`,
    );
    expect(functions).toHaveLength(12);
    for (const {
      name,
      config,
      definer,
      anon,
      signed_in,
      service,
    } of functions) {
      expect(config, String(name)).toEqual(['search_path=""']);
      expect({ anon, service }, String(name)).toEqual({
        anon: false,
        service: false,
      });
      const entry = /\.(seating_layout|save_seating)$/.test(String(name));
      expect(signed_in, String(name)).toBe(entry);
      expect(definer, String(name)).toBe(
        entry && String(name).startsWith("private."),
      );
    }
    // Seats are read and written through functions only, as before.
    for (const role of ["anon", "authenticated"])
      for (const right of ["select", "insert", "update", "delete"])
        expect(
          (
            await w.all<{ may: boolean }>(
              "select has_table_privilege($1,'public.event_seats',$2) may",
              [role, right],
            )
          )[0].may,
        ).toBe(false);
  });
});

describe("events from before the migration", () => {
  it("keep their seats, bookings, waitlists and tickets", async () => {
    const w = await open(files[files.indexOf(latest) - 1]);
    const { host, ana, ben, cam } = w.people;
    const event = await w.draft({ category: "concert" });
    await w.call(host, "assign_seating", [
      event.id,
      event.version,
      event.category,
      2,
      12,
    ]);
    const [{ id: standing }] = await w.all<{ id: string }>(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Standing',20000,3) returning id",
      [event.id],
    );
    await w.publish(event);
    const first = await w.look(event.session);
    const paid = await w.hold(
      ana,
      event.session,
      first.seats.slice(0, 20).map((s) => s.id),
    );
    const [ticket] = await w.pay(ana, paid);
    const held = await w.hold(
      ana,
      event.session,
      first.seats.slice(20).map((s) => s.id),
    );
    const waiting = await w.call<{ id: string }>(ben, "join_waitlist", [
      event.session,
      event.category,
      2,
    ]);
    const before = {
      show: await w.look(event.session),
      later: await w.look(event.later),
      booking: await w.call(ana, "reservation", [paid.id, false]),
      tickets: await w.call(ana, "booking_tickets", [paid.id]),
      details: await w.as(null, "select * from public.event_details", []),
      seats: await w.all<object>(
        "select * from public.event_seats order by id",
      ),
    };

    await w.apply(latest);

    // Everything an old client reads is still there and still the same.
    for (const [then, session] of [
      [before.show, event.session],
      [before.later, event.later],
    ] as const) {
      const now = await w.look(session);
      expect(now).toEqual({
        ...then,
        server_now: expect.any(String),
        preview: "concert",
        sections: [
          { name: "Main", level: "floor", beside: false, aisles: null },
        ],
      });
    }
    expect(await w.call(ana, "reservation", [paid.id, false])).toEqual({
      ...(before.booking as object),
      server_now: expect.any(String),
    });
    expect(await w.call(ana, "booking_tickets", [paid.id])).toEqual(
      before.tickets,
    );
    expect(await w.as(null, "select * from public.event_details", [])).toEqual(
      before.details,
    );
    expect(await w.all("select * from public.event_seats order by id")).toEqual(
      before.seats.map((row) => ({
        ...row,
        section_index: 0,
        level: "floor",
        beside: false,
        aisles: null,
        accessible: false,
        blocked: false,
      })),
    );

    // And everything still works: the queue, the door, a sale and the refusal.
    await w.call(ana, "reservation", [held.id, true]);
    const offer = await w.call<{ state: string; booking_id: string }>(
      ben,
      "respond_to_waitlist",
      [waiting.id, "accept"],
    );
    expect(offer.state).toBe("accepted");
    expect(
      (
        await w.call<{ items: { label: string }[] }>(ben, "reservation", [
          offer.booking_id,
          false,
        ])
      ).items.map((item) => item.label),
    ).toEqual(["Main B10", "Main B9"]);
    await w.hold(
      cam,
      event.session,
      [first.seats[23].id],
      [{ category_id: standing, quantity: 3 }],
    );
    expect(
      await w.call(host, "check_in_ticket", [
        event.id,
        event.session,
        ticket.code,
      ]),
    ).toMatchObject({ status: "accepted", label: ticket.label });
    const [{ version }] = await w.all<{ version: number }>(
      "select version from public.events where id=$1",
      [event.id],
    );
    for (const [name, values] of [
      ["assign_seating", [event.id, version, event.category, 2, 2]],
      ["save_seating", [event.id, version, strips(event, ["Main", 2])]],
    ] as const)
      await expect(w.call(host, name, [...values])).rejects.toEqual(
        code("PT409"),
      );
    // The capacity of an old layout is still the host's to change. Without a
    // position, the category with the lowest id is the editor's, as before.
    await w.call(host, "save_event", [
      event.id,
      version,
      w.details({ capacity: 60 }),
    ]);
    expect(
      await w.all(
        "select capacity from public.event_ticket_categories where event_id=$1 order by id limit 1",
        [event.id],
      ),
    ).toEqual([{ capacity: 60 }]);
    await w.db.close();
  });
});
