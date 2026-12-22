import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dateRange } from "@/lib/catalogue";

const host = randomUUID();
const customer = randomUUID();
const hour = 3_600_000;
const day = 24 * hour;
let db: PGlite;

type Options = {
  title: string;
  category?: string;
  city?: string;
  /** Hours from now, or null for a session that has been canceled. */
  sessions?: { at: number | string; canceled?: true }[];
  /** Taka and capacity. A capacity of 0 cannot be stored, so 1 is the least. */
  tickets?: [taka: number, capacity: number][];
  status?: string;
  /** When each publication happened, in days from now. */
  published?: number[];
};
const ids: Record<string, string> = {};
const time = (at: number | string) =>
  typeof at === "string" ? at : new Date(Date.now() + at * hour).toISOString();
async function add({
  title,
  category = "concert",
  city = "Dhaka",
  sessions = [{ at: 48 }],
  tickets = [[500, 10]],
  status = "published",
  published = [-1],
}: Options) {
  const id = (ids[title] = randomUUID());
  await db.query(
    "insert into public.events(id,host_id,slug,title,description,category,organizer_name,status) values($1,$2,$3,$4,'About it',$5,'Organizer',$6)",
    [id, host, `event-${id}`, title, category, status],
  );
  await db.query(
    "insert into public.event_venues(event_id,name,address,city) values($1,'Hall','1 Road',$2)",
    [id, city],
  );
  for (const { at, canceled } of sessions) {
    const start = time(at);
    const end = new Date(Date.parse(start) + 2 * hour).toISOString();
    await db.query(
      "insert into public.event_sessions(event_id,starts_at,ends_at,canceled_at) values($1,$2,$3,$4)",
      [id, start, end, canceled ? new Date().toISOString() : null],
    );
  }
  for (const [taka, capacity] of tickets)
    await db.query(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,$2,$3,$4)",
      [id, `Ticket ${taka}`, taka * 100, capacity],
    );
  for (const at of published)
    await db.query(
      "insert into public.event_reviews(event_id,actor_id,previous_status,new_status,created_at) values($1,$2,'pending_review','published',$3)",
      [id, host, new Date(Date.now() + at * day).toISOString()],
    );
}
async function as<T>(user: string | null, sql: string, values: unknown[]) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user ?? "",
    ]);
    return (await tx.query<T>(sql, values)).rows;
  });
}
type Result = {
  events: { title: string; booking: string }[];
  total: number;
  page: number;
};
/** Always asks as an anonymous visitor, like the site does. */
async function browse(args: Record<string, unknown> = {}) {
  const names = Object.keys(args);
  const list = names.map((name, i) => `p_${name} => $${i + 1}`).join(",");
  const rows = await as<{ result: Result }>(
    null,
    `select public.browse_events(${list}) result`,
    Object.values(args),
  );
  return rows[0].result;
}
const titles = async (args?: Record<string, unknown>) =>
  (await browse(args)).events.map((event) => event.title);

async function sessionOf(title: string, index = 0) {
  const { rows } = await db.query<{ id: string }>(
    "select id from public.event_sessions where event_id=$1 order by starts_at",
    [ids[title]],
  );
  return rows[index].id;
}
async function buy(title: string, quantity: number, index = 0) {
  const { rows } = await db.query<{ id: string }>(
    "select id from public.event_ticket_categories where event_id=$1",
    [ids[title]],
  );
  const [booking] = await as<{ booking: { id: string } }>(
    customer,
    "select public.create_reservation($1,$2,$3,$4) booking",
    [
      await sessionOf(title, index),
      randomUUID(),
      [],
      JSON.stringify([{ category_id: rows[0].id, quantity }]),
    ],
  );
  return booking.booking.id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/support/reservation-fixture.sql", "utf8"));
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [host, customer])
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [id],
    );
  // The approval workflow has its own tests; events only need the row.
  const { rows } = await db.query<{ id: string }>(
    "insert into public.host_applications(applicant_id,organizer_name,contact_email,contact_phone,description,status,reviewed_at) values($1,'Organizer','host@example.com','+8801712345678','We organize community concerts and cultural events.','approved',now()) returning id",
    [host],
  );
  await db.query(
    "insert into public.host_profiles(user_id,application_id,organizer_name,contact_email,contact_phone,description) values($1,$2,'Organizer','host@example.com','+8801712345678','Community events')",
    [host, rows[0].id],
  );
});
afterAll(async () => {
  await db?.close();
});

describe("browse_events on embedded PostgreSQL", () => {
  it("filters by price, sorts, and leaves the old search as it was", async () => {
    await add({ title: "Cheap", sessions: [{ at: 72 }], tickets: [[200, 10]] });
    await add({
      title: "Two prices",
      sessions: [{ at: 24 }],
      tickets: [
        [300, 10],
        [900, 10],
      ],
      published: [-9, -1],
    });
    await add({ title: "Free", tickets: [[0, 10]], published: [-3] });
    await add({ title: "Hidden draft", status: "draft", published: [] });

    expect(await titles()).toEqual(["Two prices", "Free", "Cheap"]);
    expect(await titles({ sort: "price" })).toEqual([
      "Free",
      "Cheap",
      "Two prices",
    ]);
    // Publishing again on day -1 does not make an old event new.
    expect(await titles({ sort: "newest" })).toEqual([
      "Cheap",
      "Free",
      "Two prices",
    ]);
    expect(await titles({ sort: "nonsense" })).toEqual(await titles());
    expect(await titles({ min: 90000 })).toEqual(["Two prices"]);
    expect(await titles({ max: 20000 })).toEqual(["Free", "Cheap"]);
    expect(await titles({ max: 0 })).toEqual(["Free"]);
    // No single ticket costs between 400 and 800.
    expect(await titles({ min: 40000, max: 80000 })).toEqual([]);
    expect(await titles({ query: "two", category: "concert" })).toEqual([
      "Two prices",
    ]);
    expect(await titles({ location: "dhak", min: 20000 })).toEqual([
      "Two prices",
      "Cheap",
    ]);

    const [{ result }] = await as<{ result: Result }>(
      null,
      "select public.search_events() result",
      [],
    );
    expect(result.events.map((event) => event.title)).toEqual(await titles());
    expect(result.events[0]).not.toHaveProperty("booking");
    expect((await browse()).events[0]).not.toHaveProperty("place");
  });

  it("matches Dhaka calendar days and ignores canceled sessions", async () => {
    // 23:30 on the 19th and 00:30 on the 20th in Dhaka share a UTC day.
    await add({
      title: "Late",
      city: "Sylhet",
      sessions: [{ at: "2099-12-19T23:30:00+06:00" }],
    });
    await add({
      title: "Early",
      city: "Sylhet",
      sessions: [
        { at: "2099-12-20T00:30:00+06:00" },
        { at: "2099-12-26T18:00:00+06:00", canceled: true },
      ],
    });
    const on = (from: string | null, to: string | null) =>
      titles({ location: "Sylhet", from, to });
    expect(await on("2099-12-19", "2099-12-19")).toEqual(["Late"]);
    expect(await on("2099-12-20", "2099-12-20")).toEqual(["Early"]);
    expect(await on("2099-12-19", "2099-12-20")).toEqual(["Late", "Early"]);
    expect(await on("2099-12-20", null)).toEqual(["Early"]);
    expect(await on("2099-12-26", "2099-12-26")).toEqual([]);
    // The days that "This weekend" sends for a Wednesday in that week.
    const weekend = dateRange(
      { date: "", when: "weekend" },
      Date.parse("2099-12-16T12:00:00+06:00"),
    )!;
    expect(await on(weekend.from, weekend.to)).toEqual(["Late"]);
  });

  it("knows open, sold out and closed from real bookings", async () => {
    const find = { location: "Khulna" };
    const booking = async (title: string) =>
      (await browse({ ...find, query: title })).events[0]?.booking;
    await add({ title: "Small room", city: "Khulna", tickets: [[100, 2]] });
    await add({
      title: "Two nights",
      city: "Khulna",
      sessions: [{ at: 24 }, { at: 48 }],
      tickets: [[100, 2]],
    });
    await add({
      title: "On stage now",
      city: "Khulna",
      sessions: [{ at: -1 }],
    });
    expect(await booking("Small room")).toBe("open");
    const held = await buy("Small room", 2);
    await buy("Two nights", 2, 0);
    expect(await booking("Small room")).toBe("sold_out");
    expect(await booking("Two nights")).toBe("open");
    expect(await booking("On stage now")).toBe("closed");
    expect(await titles({ ...find, available: true })).toEqual(["Two nights"]);

    // A hold that has run out is free at once, before anything expires it.
    await db.query(
      "update public.bookings set expires_at=now()-interval '1 second' where id=$1",
      [held],
    );
    expect(await booking("Small room")).toBe("open");
    const { rows } = await db.query<{ state: string }>(
      "select state from public.bookings where id=$1",
      [held],
    );
    expect(rows[0].state).toBe("pending");
  });

  it("counts numbered seats per session", async () => {
    await add({ title: "Seated", city: "Bogura", tickets: [[100, 2]] });
    const category = (
      await db.query<{ id: string }>(
        "update public.event_ticket_categories set inventory_kind='numbered' where event_id=$1 returning id",
        [ids.Seated],
      )
    ).rows[0].id;
    const seats: string[] = [];
    for (const number of [1, 2])
      seats.push(
        (
          await db.query<{ id: string }>(
            "insert into public.event_seats(event_id,category_id,row_label,seat_number,row_index,columns,label) values($1,$2,'A',$3,0,2,$4) returning id",
            [ids.Seated, category, number, `A${number}`],
          )
        ).rows[0].id,
      );
    const hold = async (seat: string) =>
      as(customer, "select public.create_reservation($1,$2,$3,'[]')", [
        await sessionOf("Seated"),
        randomUUID(),
        [seat],
      ]);
    const booking = async () =>
      (await browse({ location: "Bogura" })).events[0].booking;
    await hold(seats[0]);
    expect(await booking()).toBe("open");
    await hold(seats[1]);
    expect(await booking()).toBe("sold_out");
  });

  it("tells visitors nothing about drafts or review history", async () => {
    const [row] = await as<{ booking: null; at: null }>(
      null,
      "select private.event_booking($1) booking, private.event_first_published($1) at",
      [ids["Hidden draft"]],
    );
    expect(row).toEqual({ booking: null, at: null });
    await expect(
      as(null, "select * from public.event_reviews", []),
    ).rejects.toThrow();
  });

  it("pages in a stable order, twelve at a time", async () => {
    for (let i = 0; i < 14; i++)
      await add({
        title: `Page ${String(i).padStart(2, "0")}`,
        city: "Rajshahi",
        sessions: [{ at: "2099-06-01T18:00:00+06:00" }],
      });
    const first = await browse({ location: "Rajshahi" });
    const second = await browse({ location: "Rajshahi", page: 2 });
    expect([first.total, first.events.length, second.events.length]).toEqual([
      14, 12, 2,
    ]);
    expect(
      new Set([...first.events, ...second.events].map((event) => event.title))
        .size,
    ).toBe(14);
  });
});
