import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Inventory } from "@/lib/reservations";
import {
  code,
  functionRights,
  migrations,
  openWorld,
  type Person,
  type Show,
  type World,
} from "../support/world";

// F3 and F4, docs/showtimes-and-sales-rules.md, on embedded PostgreSQL. What
// happens at the same moment needs two connections: tests/native/sales-rules.mjs.
const latest = "20261230090000_showtimes_and_sales_rules.sql";
const says = (message: string | RegExp) =>
  expect.objectContaining({
    code: "PT409",
    message: expect.stringMatching(message),
  });
type Row = Record<string, unknown> & { id?: string | null };
type Saved = { id: string; version: number; status: string };
type Detail = Saved & {
  venue: { hall: string };
  sessions: {
    id: string;
    starts_at: string;
    ends_at: string;
    canceled_at: string | null;
  }[];
  tickets: (Row & { id: string; name: string; kind: string })[];
  starting_price: number | null;
  customer_limit: number | null;
};
const time = (day: number, from: number, to: number): Row => ({
  starts_at: `2099-12-${day}T${from}:00:00+06:00`,
  ends_at: `2099-12-${day}T${to}:00:00+06:00`,
});
const ga = (name = "Entry", more: Row = {}): Row => ({
  name,
  price_minor: 10000,
  capacity: 5,
  ...more,
});
const from = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000).toISOString();
const some = (quantity: number, category = 0, session = 0) => ({
  session,
  tickets: [[category, quantity]] as [number, number][],
});

describe("showtimes and sales rules, on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  const plain = (more: Row = {}) => ({
    title: "Evening",
    description: "An evening.",
    category: "other",
    venue_name: `House ${randomUUID()}`,
    address: "Dhanmondi",
    city: "Dhaka",
    ...time(20, 14, 16),
    ticket_name: "Entry",
    price_minor: 10000,
    capacity: 5,
    ...more,
  });
  const save = (event: Saved | null, data: Row, host: Person = "host") =>
    w.call<Saved>(w.id[host], "save_event", [
      event?.id ?? null,
      event?.version ?? null,
      JSON.stringify(data),
    ]);
  const move = (event: Saved, action: string, who: Person = "host") =>
    w.call<Saved>(w.id[who], "transition_event", [
      event.id,
      event.version,
      action,
      null,
    ]);
  const read = async ({ id }: { id: string }, who: Person = "host") =>
    (
      await w.as<{ d: Detail }>(
        w.id[who],
        "select to_jsonb(d) d from public.event_details d where id=$1",
        [id],
      )
    )[0].d;
  async function publish(data: Row, host: Person = "host") {
    const sent = await move(await save(null, data, host), "submit", host);
    return move(sent, "publish", "admin");
  }
  /** As the helpers of the world know an event, its showtimes by time. */
  async function asShow(event: { id: string }): Promise<Show> {
    const { sessions, tickets } = await read(event, "admin");
    return {
      id: event.id,
      title: "",
      sessions: sessions
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
        .map(({ id }) => id),
      categories: tickets.map(({ id }) => id),
    };
  }
  const look = async (show: Show, session = 0) =>
    w.call<Inventory>(null, "session_availability", [show.sessions[session]]);
  const set = (id: string, starts: string | null, ends: string | null) =>
    w.all(
      "update public.event_ticket_categories set sale_starts_at=$2,sale_ends_at=$3 where id=$1",
      [id, starts, ends],
    );
  const limit = (show: Show, most: number | null) =>
    w.all("update public.events set customer_limit=$2 where id=$1", [
      show.id,
      most,
    ]);
  const join = (
    who: Person,
    show: Show,
    quantity = 1,
    category = 0,
    session = 0,
  ) =>
    w.call<{ id: string; state: string }>(w.id[who], "join_waitlist", [
      show.sessions[session],
      show.categories[category],
      quantity,
    ]);
  const states = async (show: Show) =>
    (
      await w.all<{ state: string }>(
        "select state from private.waitlist_entries where event_id=$1 order by created_at",
        [show.id],
      )
    ).map(({ state }) => state);

  describe("F3", () => {
    it("adds, changes and removes showtimes, 1 to 20", async () => {
      let event = await save(
        null,
        plain({ sessions: [time(20, 14, 16), time(21, 14, 16)] }),
      );
      const [a, b] = (await read(event)).sessions;
      event = await save(
        event,
        plain({
          sessions: [{ id: b.id, ...time(22, 10, 12) }, time(23, 8, 9)],
        }),
      );
      const { sessions } = await read(event);
      expect(sessions).toHaveLength(2);
      expect(sessions.map(({ id }) => id)).not.toContain(a.id);
      expect(sessions.find(({ id }) => id === b.id)!.starts_at).toBe(
        "2099-12-22T04:00:00+00:00",
      );
      for (const rows of [
        [],
        Array.from({ length: 21 }, () => time(20, 14, 16)),
        [{ id: randomUUID(), ...time(20, 14, 16) }],
        [
          { id: b.id, ...time(20, 14, 16) },
          { id: b.id, ...time(21, 14, 16) },
        ],
      ])
        await expect(save(event, plain({ sessions: rows }))).rejects.toEqual(
          code("22023"),
        );
      await expect(
        save(event, plain({ sessions: [time(20, 16, 14)] })),
      ).rejects.toEqual(code("23514"));
    });

    it("keeps a showtime that was held, booked or waited for", async () => {
      const data = plain({ sessions: [time(20, 14, 16), time(21, 14, 16)] });
      let event = await publish({
        ...data,
        tickets: [ga("Entry", { capacity: 1 })],
      });
      const show = await asShow(event);
      const held = await w.hold(w.id.nusrat, show, some(1, 0, 0));
      await join("arif", show);
      const rows = [
        { id: show.sessions[0], ...time(20, 14, 16) },
        { id: show.sessions[1], ...time(21, 14, 16) },
      ];
      const change = (sessions: Row[]) => save(event, { ...data, sessions });
      await expect(change([rows[1]])).rejects.toEqual(
        says(/^The showtime on 20 Dec 2099, 14:00 .* cannot be removed\.$/),
      );
      await expect(
        change([{ ...rows[0], ...time(20, 15, 16) }, rows[1]]),
      ).rejects.toEqual(says("Schedule and refund policy"));
      // The other one is free to go, and the same time again is no change.
      event = await change([rows[0]]);
      expect((await read(event)).sessions).toHaveLength(1);
      // A hold that is gone was still a hold.
      await w.call(w.id.nusrat, "reservation", [held.id, true]);
      await expect(change([time(25, 10, 11)])).rejects.toEqual(
        says("cannot be removed"),
      );
    });

    it("refuses overlaps within one event, and one may start when another ends", async () => {
      const data = plain({ sessions: [time(20, 14, 16), time(20, 15, 17)] });
      const event = await save(null, data);
      await expect(move(event, "submit")).rejects.toEqual(
        says(
          /another showtime of this event: 20 Dec 2099, 14:00; 20 Dec 2099, 15:00\.$/,
        ),
      );
      const { sessions } = await read(event);
      const touching = await save(event, {
        ...data,
        sessions: [
          { id: sessions[0].id, ...time(20, 14, 16) },
          { id: sessions[1].id, ...time(20, 16, 18) },
        ],
      });
      expect((await move(touching, "submit")).status).toBe("pending_review");
    });

    it("refuses overlaps between hosts, whatever the capitals and spaces, and names nobody", async () => {
      const house = `Big House ${randomUUID()}`;
      const at = (venue_name: string, city: string, hall: string, row: Row) =>
        plain({
          title: "Secret dinner",
          venue_name,
          city,
          hall,
          sessions: [row],
        });
      await publish(at(house, "Dhaka", "Hall 2", time(20, 14, 16)), "rival");
      const clash = await save(
        null,
        at(
          `  ${house.toUpperCase().replace(" ", "   ")} `,
          "DHAKA",
          " hall  2",
          time(20, 15, 17),
        ),
      );
      const refused = await move(clash, "submit").catch((error) => error);
      expect(refused).toEqual(
        says(/another event in the same hall: 20 Dec 2099, 15:00\.$/),
      );
      expect(refused.message).not.toMatch(/secret|dinner/i);
      // Another hall, another city, the main hall and the minute it ends are free.
      for (const data of [
        at(house, "Dhaka", "Hall 3", time(20, 15, 17)),
        at(house, "Sylhet", "Hall 2", time(20, 15, 17)),
        at(house, "Dhaka", "", time(20, 15, 17)),
        at(house, "Dhaka", "Hall 2", time(20, 16, 18)),
      ])
        expect((await publish(data)).status).toBe("published");
      await expect(
        publish(at(house, "Dhaka", "Main hall", time(20, 16, 18))),
      ).rejects.toEqual(says("Hall conflict"));
    });

    it("checks again when an administrator approves", async () => {
      const data = plain();
      // Neither takes up the hall while it waits.
      const first = await move(await save(null, data), "submit");
      const second = await move(
        await save(null, data, "rival"),
        "submit",
        "rival",
      );
      await move(first, "publish", "admin");
      await expect(move(second, "publish", "admin")).rejects.toEqual(
        says("Hall conflict"),
      );
      expect((await read(second, "admin")).status).toBe("pending_review");
      // Sending it back is still possible.
      await w.call(w.id.admin, "transition_event", [
        second.id,
        second.version,
        "request_changes",
        "Choose another hall.",
      ]);
    });

    it("counts a draft with confirmed bookings, and no canceled showtime", async () => {
      const data = plain();
      const event = await publish(data);
      const show = await asShow(event);
      await w.buy(w.id.nusrat, show, some(1));
      const draft = await save(event, data);
      expect(draft.status).toBe("draft");
      const rival = await save(null, data, "rival");
      await expect(move(rival, "submit", "rival")).rejects.toEqual(
        says("Hall conflict"),
      );
      await w.change(show, 0, null);
      expect((await move(rival, "submit", "rival")).status).toBe(
        "pending_review",
      );
    });

    it("lets an unsold draft go without taking up the hall", async () => {
      const data = plain();
      await save(await publish(data), data);
      expect((await publish(data, "rival")).status).toBe("published");
    });

    it("refuses to move a session into a taken hall, and undoes everything", async () => {
      const data = plain();
      await publish({ ...data, sessions: [time(24, 14, 16)] }, "rival");
      const show = await asShow(await publish(data));
      const { tickets } = await w.buy(w.id.nusrat, show, some(1));
      await expect(w.change(show, 0, "2099-12-24T09:00:00Z")).rejects.toEqual(
        says(/same hall: 24 Dec 2099, 15:00\.$/),
      );
      const after = await w.ticketsOf(w.id.nusrat, {
        id: (
          await w.all<{ id: string }>(
            "select id from public.bookings where event_id=$1",
            [show.id],
          )
        )[0].id,
      });
      expect(after[0].code).toBe(tickets[0].code);
      expect((await read(show)).sessions[0].starts_at).toBe(
        "2099-12-20T08:00:00+00:00",
      );
      await w.change(show, 0, "2099-12-24T10:00:00Z");
    });

    it("keeps the hall once there are confirmed bookings", async () => {
      const data = plain({ hall: "Hall 1" });
      let event = await publish(data);
      await w.buy(w.id.nusrat, await asShow(event), some(1));
      await expect(save(event, { ...data, hall: "Hall 2" })).rejects.toEqual(
        says("The venue has confirmed bookings"),
      );
      // A form that knows nothing about halls changes nothing.
      const without: Row = { ...data };
      delete without.hall;
      event = await save(event, without);
      expect((await read(event)).venue.hall).toBe("Hall 1");
    });

    it("forgets what is over, so that an old event can still be edited", async () => {
      const over = plain({ starts_at: from(-5), ends_at: from(-3) });
      await publish(over);
      expect((await publish(over, "rival")).status).toBe("published");
      // One that is still on counts.
      const on = plain({ starts_at: from(-1), ends_at: from(1) });
      await publish(on);
      await expect(publish(on, "rival")).rejects.toEqual(says("Hall conflict"));
    });
  });

  describe("F4", () => {
    it("adds, changes and removes ticket types, 1 to 8", async () => {
      const data = plain({
        tickets: [
          ga("Early bird", { price_minor: 5000, sale_ends_at: from(24) }),
          ga("Regular"),
        ],
        customer_limit: 4,
      });
      let event = await save(null, data);
      let detail = await read(event);
      expect(detail.customer_limit).toBe(4);
      expect(detail.tickets.map(({ name }) => name)).toEqual([
        "Early bird",
        "Regular",
      ]);
      expect(detail.tickets[0].sale_ends_at).toBeTruthy();
      expect(detail.tickets[1]).not.toHaveProperty("sale_ends_at");
      const [early, regular] = detail.tickets;
      event = await save(event, {
        ...data,
        customer_limit: null,
        tickets: [{ ...regular, price_minor: 12000 }, ga("Late")],
      });
      detail = await read(event);
      expect(detail.customer_limit).toBeNull();
      expect(detail.tickets.map(({ name }) => name)).toEqual([
        "Regular",
        "Late",
      ]);
      expect(detail.tickets[0].id).toBe(regular.id);
      expect(detail.tickets.map(({ id }) => id)).not.toContain(early.id);
      for (const tickets of [
        [],
        Array.from({ length: 9 }, (_, n) => ga(`Type ${n}`)),
        [ga("Half", { price_minor: 0.5 })],
      ])
        await expect(save(event, { ...data, tickets })).rejects.toEqual(
          code("22023"),
        );
      for (const wrong of [
        {
          tickets: [
            ga("Never", { sale_starts_at: from(2), sale_ends_at: from(1) }),
          ],
        },
        { customer_limit: 0 },
        { customer_limit: 21 },
      ])
        await expect(save(event, { ...data, ...wrong })).rejects.toEqual(
          code("23514"),
        );
    });

    it("keeps a ticket type with bookings or waitlist entries", async () => {
      const data = plain({ tickets: [ga("A", { capacity: 1 }), ga("B")] });
      const event = await publish(data);
      const show = await asShow(event);
      const { tickets } = await read(event);
      await w.hold(w.id.nusrat, show, some(1));
      await expect(
        save(event, { ...data, tickets: [tickets[1]] }),
      ).rejects.toEqual(says("the ticket type A, so it cannot be removed"));
      const next = await save(event, { ...data, tickets: [tickets[0]] });
      expect((await read(next)).tickets).toHaveLength(1);
    });

    it("sells between the start and the end, and not a moment before or after", async () => {
      const show = await w.show({
        tickets: [
          ["Early", 5000, 9],
          ["Usual", 9000, 9],
        ],
      });
      const [early] = show.categories;
      await set(early, from(1), null);
      await expect(w.hold(w.id.nusrat, show, some(1))).rejects.toEqual(
        says(/^Not on sale yet: Early\. Sales start on .* \(Dhaka time\)\.$/),
      );
      await set(early, from(-1), from(1));
      const held = await w.hold(w.id.nusrat, show, some(1));
      await set(early, null, from(-1));
      await expect(w.hold(w.id.arif, show, some(1))).rejects.toEqual(
        says(/^The sale has ended: Early\./),
      );
      // Together with one that is on sale it is refused too.
      await expect(
        w.hold(w.id.arif, show, {
          tickets: [
            [1, 1],
            [0, 1],
          ],
        }),
      ).rejects.toEqual(says("The sale has ended"));
      expect((await w.hold(w.id.arif, show, some(1, 1))).id).toBeTruthy();
      // What was held in time can be paid.
      const attempt = await w.call<{ id: string; amount_minor: number }>(
        w.id.nusrat,
        "begin_demo_payment",
        [held.id, randomUUID(), held.quote_version, held.refund_policy.id],
      );
      await w.service("record_demo_callback", [
        randomUUID(),
        attempt.id,
        held.id,
        attempt.amount_minor,
        "BDT",
        "succeeded",
      ]);
      expect(await w.ticketsOf(w.id.nusrat, held)).toHaveLength(1);
    });

    it("shows what is not on sale as not free, with its times", async () => {
      const show = await w.show({
        tickets: [
          ["Early", 5000, 9],
          ["Usual", 9000, 9],
        ],
      });
      const before = await look(show);
      expect(before.categories[0]).not.toHaveProperty("sale_ends_at");
      await set(show.categories[0], null, from(-1));
      const { categories } = await look(show);
      expect(categories.map(({ remaining }) => remaining)).toEqual([0, 9]);
      expect(categories[0]).toHaveProperty("sale_ends_at");
    });

    it("keeps the dates when the seating is saved, and closes those seats", async () => {
      const data = plain({
        tickets: [ga("Stalls", { sale_ends_at: from(1) })],
      });
      let event = await save(null, data);
      const [stalls] = (await read(event)).tickets;
      const hall = (prices: Row[]) => ({
        room: null,
        categories: prices,
        sections: prices.map((_, category) => ({
          name: `Part ${category}`,
          category,
          rows: 1,
          columns: 3,
        })),
      });
      const seat = async (prices: Row[]) => {
        await w.call(w.id.host, "save_seating", [
          event.id,
          event.version,
          JSON.stringify(hall(prices)),
        ]);
        event = await read(event);
        return (await read(event)).tickets;
      };
      const seats = [{ id: stalls.id, name: "Stalls", price_minor: 10000 }];
      let tickets = await seat([
        ...seats,
        { id: null, name: "Balcony", price_minor: 7000 },
      ]);
      expect(tickets.map(({ kind }) => kind)).toEqual(["numbered", "numbered"]);
      expect(tickets[0].sale_ends_at).toBe(stalls.sale_ends_at);
      // The event editor sets them for any price, and cannot remove one.
      event = await save(event, {
        ...data,
        tickets: [tickets[0], { ...tickets[1], sale_starts_at: from(5) }],
      });
      await expect(
        save(event, { ...data, tickets: [tickets[0]] }),
      ).rejects.toEqual(says("seating editor"));
      tickets = await seat(tickets);
      expect(tickets[1].sale_starts_at).toBeTruthy();
      await expect(
        seat(
          Array.from({ length: 8 }, (_, n) => ({
            name: `P${n}`,
            price_minor: 1,
          })),
        ),
      ).resolves.toHaveLength(8);
      event = await save(event, {
        ...data,
        tickets: (await read(event)).tickets.map((t, n) =>
          n ? t : { ...t, sale_starts_at: from(5), sale_ends_at: null },
        ),
      });
      event = await move(await move(event, "submit"), "publish", "admin");
      const inventory = await look(await asShow(event));
      const closed = inventory.categories[0].id;
      for (const seat of inventory.seats)
        expect(seat.available).toBe(seat.category_id !== closed);
      await expect(
        w.hold(w.id.nusrat, await asShow(event), {
          seats: [inventory.seats.find((s) => s.category_id === closed)!.id],
        }),
      ).rejects.toEqual(says("Not on sale yet"));
    });

    it("counts one customer over all showtimes, with holds and passed on tickets", async () => {
      const show = await w.show({
        sessions: [
          ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
          ["2099-12-21T13:00:00Z", "2099-12-21T15:00:00Z"],
        ],
      });
      await limit(show, 3);
      const over = says(
        /^This is over the limit\. .*up to 3 tickets.* have \d already\.$/,
      );
      await expect(w.hold(w.id.nusrat, show, some(4))).rejects.toEqual(over);
      const bought = await w.buy(w.id.nusrat, show, some(2));
      await expect(w.hold(w.id.nusrat, show, some(2, 0, 1))).rejects.toEqual(
        over,
      );
      await w.give("nusrat", bought.tickets[0], "arif");
      const held = await w.hold(w.id.nusrat, show, some(1, 0, 1));
      await expect(w.hold(w.id.nusrat, show, some(1))).rejects.toEqual(over);
      // Whoever got one has all of their own, and a hold that is let go is free.
      await w.hold(w.id.arif, show, some(3));
      await w.call(w.id.nusrat, "reservation", [held.id, true]);
      await w.hold(w.id.nusrat, show, some(1));
      // Money back frees a place too.
      await w.settle(
        await w.refund(w.id.nusrat, bought, [bought.tickets[1]]),
        "succeeded",
      );
      await w.hold(w.id.nusrat, show, some(1));
    });

    it("lets the smaller limit win for a guest of a private event", async () => {
      const show = await w.show();
      await w.all("update public.events set visibility='private' where id=$1", [
        show.id,
      ]);
      const invite = async (who: Person, most: number) => {
        const { id } = await w.call<{ id: string }>(w.id.host, "invite_guest", [
          show.id,
          `${who}@example.test`,
          most,
          from(1),
        ]);
        await w.call(w.id[who], "respond_to_invitation", [id, "accept"]);
      };
      await limit(show, 2);
      await invite("nusrat", 5);
      await invite("arif", 1);
      await expect(w.hold(w.id.nusrat, show, some(3))).rejects.toEqual(
        says("over the limit"),
      );
      await expect(w.hold(w.id.arif, show, some(2))).rejects.toEqual(
        says("over your limit"),
      );
      await w.hold(w.id.nusrat, show, some(2));
    });

    it("asks the same of the waitlist", async () => {
      const show = await w.show({ tickets: [["Early", 5000, 1]] });
      await w.hold(w.id.bela, show, some(1));
      await set(show.categories[0], null, from(-1));
      await expect(join("nusrat", show)).rejects.toEqual(
        says("The sale has ended"),
      );
      await set(show.categories[0], from(1), null);
      await expect(join("nusrat", show)).rejects.toEqual(
        says("Not on sale yet"),
      );
      await set(show.categories[0], null, null);
      await limit(show, 1);
      await expect(join("bela", show)).rejects.toEqual(says("over the limit"));
      expect((await join("nusrat", show)).state).toBe("queued");
    });

    it("skips an offer outside the sale or over the limit, and keeps the queue", async () => {
      const show = await w.show({
        tickets: [
          ["Small", 5000, 2],
          ["Large", 5000, 50],
        ],
      });
      const full = await w.hold(w.id.bela, show, some(2));
      await join("nusrat", show, 1);
      await join("arif", show, 1);
      await limit(show, 2);
      // She has her two in the meantime.
      const own = await w.hold(w.id.nusrat, show, some(2, 1));
      await set(show.categories[0], null, from(-1));
      await w.call(w.id.bela, "reservation", [full.id, true]);
      expect(await states(show)).toEqual(["queued", "queued"]);
      await set(show.categories[0], null, null);
      await look(show);
      expect(await states(show)).toEqual(["queued", "offered"]);
      await w.call(w.id.nusrat, "reservation", [own.id, true]);
      expect(await states(show)).toEqual(["offered", "offered"]);
    });

    it("does not offer one customer more than the limit in one go", async () => {
      const show = await w.show({
        tickets: [
          ["A", 5000, 1],
          ["B", 5000, 1],
        ],
      });
      const full = await w.hold(w.id.bela, show, {
        tickets: [
          [0, 1],
          [1, 1],
        ],
      });
      await join("nusrat", show, 1, 0);
      await join("nusrat", show, 1, 1);
      await limit(show, 1);
      await w.call(w.id.bela, "reservation", [full.id, true]);
      expect(await states(show)).toEqual(["offered", "queued"]);
    });

    it("leaves ended ticket types out of Explore", async () => {
      const show = await w.show({
        tickets: [
          ["Early", 5000, 9],
          ["Usual", 9000, 9],
        ],
      });
      type Found = {
        total: number;
        events: { booking: string; starting_price: number | null }[];
      };
      const browse = async (more = "") =>
        (
          await w.as<{ r: Found }>(
            null,
            `select public.browse_events(p_query => $1 ${more}) r`,
            [show.title],
          )
        )[0].r;
      expect((await browse()).events[0].starting_price).toBe(5000);
      // One that is still to come counts.
      await set(show.categories[0], from(1), null);
      expect((await browse()).events[0].starting_price).toBe(5000);
      await set(show.categories[0], null, from(-1));
      expect((await browse()).events[0]).toMatchObject({
        starting_price: 9000,
        booking: "open",
      });
      expect((await browse(", p_max => 6000")).total).toBe(0);
      await set(show.categories[1], null, from(-1));
      expect((await browse()).events[0]).toMatchObject({
        starting_price: null,
        booking: "closed",
      });
      expect((await browse(", p_available => true")).total).toBe(0);
    });
  });

  it("saves as before without the lists, and changes nothing about them", async () => {
    const data = plain({
      sessions: [time(20, 14, 16), time(21, 14, 16)],
      tickets: [ga("Early", { sale_ends_at: from(3) }), ga("Usual")],
      customer_limit: 5,
      hall: "Hall 7",
    });
    const event = await save(null, data);
    const before = await read(event);
    const after = await read(
      await save(event, plain({ ticket_name: "Renamed" })),
    );
    expect(after.sessions).toHaveLength(2);
    expect(after.sessions[1]).toEqual(before.sessions[1]);
    expect(after.tickets[0]).toEqual({ ...before.tickets[0], name: "Renamed" });
    expect(after.tickets[1]).toEqual(before.tickets[1]);
    expect([after.customer_limit, after.venue.hall]).toEqual([5, "Hall 7"]);
  });

  it("keeps events from before, and opens only what it should", async () => {
    const other = await openWorld(migrations[migrations.indexOf(latest) - 1]);
    // Two that overlap in one hall were allowed until now.
    const shows = [
      await other.show(),
      await other.show({ host: other.id.rival }),
    ];
    for (const { id } of shows)
      await other.all(
        "insert into public.event_venues(event_id,name,address,city) values($1,'Hall','Road','Dhaka')",
        [id],
      );
    const old = new Map(
      (await functionRights(other)).map((fn) => [fn.name, fn]),
    );
    await other.apply(latest);
    for (const show of shows)
      expect(
        (await other.buy(other.id.nusrat, show, some(6))).tickets,
      ).toHaveLength(6);
    const rights = await functionRights(other);
    for (const fn of rights) {
      const then = old.get(fn.name);
      if (then) {
        expect({ ...fn, source: "" }).toEqual({ ...then, source: "" });
        continue;
      }
      const compares = /^private\.sale_(state|times)\(/.test(fn.name);
      expect([fn.name, fn.anon, fn.signed_in, fn.service]).toEqual([
        fn.name,
        compares,
        compares,
        compares,
      ]);
      expect([fn.name, fn.config]).toEqual([fn.name, ['search_path=""']]);
    }
    expect(rights.length - old.size).toBe(9);
    await other.db.close();
  });
});
