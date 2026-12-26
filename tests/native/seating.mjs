import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

const migration = "20261223090000_seating_sections.sql";
const conflict = (e) => e.code === "PT409";
const input = (more = {}) => ({
  title: `Hall ${randomUUID().slice(0, 8)}`,
  description: "Two storeys of seats for one evening.",
  category: "other",
  venue_name: "Grand Hall",
  // All of these events are at the same time.
  hall: randomUUID(),
  address: "1 Road",
  city: "Dhaka",
  starts_at: "2099-12-20T19:00:00+06:00",
  ends_at: "2099-12-20T21:00:00+06:00",
  ticket_name: "Stalls seat",
  price_minor: 80000,
  capacity: 100,
  ...more,
});

/** Events made the way a host makes them. */
function stage({ owner, rpc, as, ids }) {
  const one = async (sql, values) => (await owner.query(sql, values)).rows[0];
  async function draft(more) {
    const [event] = await as(
      ids.host,
      "select * from public.save_event(null,null,$1)",
      [JSON.stringify(input(more))],
    );
    const { id: session } = await one(
      "select id from public.event_sessions where event_id=$1",
      [event.id],
    );
    const { id: category } = await one(
      "select id from public.event_ticket_categories where event_id=$1",
      [event.id],
    );
    return { id: event.id, session, category };
  }
  const version = async (event) =>
    (await one("select version from public.events where id=$1", [event.id]))
      .version;
  const save = async (event, layout, user = ids.host) =>
    rpc(user, "save_seating", [
      event.id,
      await version(event),
      JSON.stringify(layout),
    ]);
  async function publish(event) {
    for (const [user, action] of [
      [ids.host, "submit"],
      [ids.admin, "publish"],
    ])
      await as(user, "select public.transition_event($1,$2,$3,null)", [
        event.id,
        await version(event),
        action,
      ]);
  }
  const look = (event) => rpc(null, "session_availability", [event.session]);
  /** Finds "Balcony B7" and gives its id. */
  const finder = ({ seats }) => {
    const known = new Map(seats.map((s) => [`${s.section} ${s.label}`, s.id]));
    return (...names) => names.map((name) => known.get(name));
  };
  return { one, draft, version, save, publish, look, finder };
}

/** Stalls of 14 rows and a balcony of 6, 20 seats each: 400 seats. */
const theatre = (event) => ({
  room: "auditorium",
  categories: [
    { id: event.category, name: "Stalls seat", price_minor: 80000 },
    { name: "Balcony seat", price_minor: 50000 },
  ],
  sections: [
    {
      name: "Stalls",
      category: 0,
      rows: 14,
      columns: 20,
      aisles: [5, 15],
      accessible: ["A1", "A2"],
      blocked: ["G10", "G11"],
    },
    { name: "Balcony", category: 1, level: "balcony", rows: 6, columns: 20 },
  ],
});
/** One price in sections of one row. */
const strips = (event, ...sections) => ({
  categories: [{ id: event.category, name: "Seat", price_minor: 10000 }],
  sections: sections.map(([name, columns, more]) => ({
    name,
    category: 0,
    rows: 1,
    columns,
    ...more,
  })),
});

export async function verifySeating(context) {
  const { owner, rpc, ids, hold, check } = context;
  const { one, draft, version, save, publish, look, finder } = stage(context);
  const race = async (...calls) => {
    const results = await Promise.allSettled(calls.map((call) => call()));
    for (const result of results)
      if (result.status === "rejected")
        assert.equal(result.reason.code, "PT409");
    return results.filter((r) => r.status === "fulfilled").length;
  };

  const hall = await draft();
  await check(
    "a 400 seat hall with stalls and a balcony is saved",
    async () => {
      const saved = await save(hall, theatre(hall));
      assert.deepEqual(
        saved.categories.map((c) => c.capacity),
        [278, 120],
      );
      await publish(hall);
      assert.equal((await look(hall)).seats.length, 400);
    },
  );
  const at = finder(await look(hall));

  await check(
    "two buyers race for one balcony seat, and one wins",
    async () => {
      // Several rounds, because one could be decided by luck.
      for (const label of ["A1", "B7", "C10", "D20", "F1"])
        assert.equal(
          await race(
            () => hold(ids.a, hall.session, at(`Balcony ${label}`)),
            () => hold(ids.b, hall.session, at(`Balcony ${label}`)),
          ),
          1,
          label,
        );
      // The same letter and number downstairs is another seat.
      assert.equal(
        await race(
          () => hold(ids.a, hall.session, at("Stalls C7")),
          () => hold(ids.b, hall.session, at("Balcony C7")),
        ),
        2,
      );
    },
  );
  await check(
    "a group across both storeys gets every seat or none",
    async () => {
      const won = await race(
        () => hold(ids.a, hall.session, at("Stalls D1", "Balcony E1")),
        () => hold(ids.b, hall.session, at("Balcony E1", "Stalls D1")),
      );
      assert.equal(won, 1);
      const { n } = await one(
        "select count(*)::int n from public.booking_items where seat_id = any($1)",
        [at("Stalls D1", "Balcony E1")],
      );
      assert.equal(n, 2);
    },
  );
  await check("nobody can hold a blocked seat", async () => {
    for (const seats of [at("Stalls G10"), at("Stalls G9", "Stalls G10")])
      await assert.rejects(
        hold(ids.a, hall.session, seats),
        (e) => e.code === "22023",
      );
    const { seats } = await look(hall);
    assert.deepEqual(
      seats.filter((s) => s.blocked).map((s) => [s.label, s.available]),
      [
        ["G10", false],
        ["G11", false],
      ],
    );
    // The database itself refuses, so a later function cannot forget it.
    const { id } = await one(
      "select id from public.bookings where session_id=$1 limit 1",
      [hall.session],
    );
    await assert.rejects(
      owner.query(
        "insert into public.booking_items(booking_id,category_id,seat_id,label,category_name,quantity,unit_price_minor) values($1,$2,$3,'Stalls G10','Stalls seat',1,0)",
        [id, hall.category, at("Stalls G10")[0]],
      ),
      conflict,
    );
  });
  await check("600 seats are allowed and 601 are not", async () => {
    const event = await draft();
    const sections = (last) => [
      { name: "Stalls", category: 0, rows: 20, columns: 24, aisles: [8, 16] },
      { name: "Balcony", category: 0, level: "balcony", rows: 5, columns: 23 },
      {
        name: "Box",
        category: 0,
        level: "balcony",
        beside: true,
        rows: 1,
        columns: last,
      },
    ];
    const categories = [{ id: event.category, name: "Seat", price_minor: 1 }];
    await assert.rejects(
      save(event, { categories, sections: sections(6) }),
      (e) => e.code === "22023" && /600/.test(e.message),
    );
    const saved = await save(event, { categories, sections: sections(5) });
    assert.equal(saved.categories[0].capacity, 600);
  });
  await check("only one of two saves of the same version counts", async () => {
    const event = await draft();
    const from = await version(event);
    const layouts = [strips(event, ["Left", 3]), strips(event, ["Right", 4])];
    const won = await race(
      ...layouts.map(
        (layout) => () =>
          rpc(ids.host, "save_seating", [
            event.id,
            from,
            JSON.stringify(layout),
          ]),
      ),
    );
    assert.equal(won, 1);
    const { n } = await one(
      "select count(distinct section)::int n from public.event_seats where event_id=$1",
      [event.id],
    );
    assert.equal(n, 1);
  });
  await check("a new layout and a booking cannot both succeed", async () => {
    for (let round = 0; round < 4; round++) {
      const event = await draft();
      await save(event, strips(event, ["Main", 3]));
      await publish(event);
      const seats = finder(await look(event))("Main A1");
      const from = await version(event);
      const calls = [
        () => hold(ids.a, event.session, seats),
        () =>
          rpc(ids.host, "save_seating", [
            event.id,
            from,
            JSON.stringify(strips(event, ["New", 5])),
          ]),
      ];
      // Either may be first at the lock, and each order has its own answer.
      if (round % 2) calls.reverse();
      const results = await Promise.allSettled(calls.map((call) => call()));
      const failed = results.filter((r) => r.status === "rejected");
      assert.equal(failed.length, 1);
      // 22023: the seat that was asked for is no longer part of the hall.
      assert.ok(["PT409", "22023"].includes(failed[0].reason.code));
    }
  });

  await check(
    "waitlist offers stay in one section and leave accessible seats",
    async () => {
      const event = await draft();
      await save(
        event,
        strips(
          event,
          ["Left", 2],
          ["Right", 4, { beside: true, accessible: ["A1"], blocked: ["A4"] }],
          ["Balcony", 2, { level: "balcony" }],
        ),
      );
      await publish(event);
      const find = finder(await look(event));
      const left = await hold(ids.other, event.session, find("Left A1"));
      const balcony = await hold(ids.other, event.session, find("Balcony A2"));
      const right = await hold(
        ids.other,
        event.session,
        find("Right A1", "Right A2", "Right A3"),
      );
      await hold(ids.other, event.session, find("Left A2", "Balcony A1"));
      const join = (user, quantity) =>
        rpc(user, "join_waitlist", [event.session, event.category, quantity]);
      // Three together is possible on the right only, and four nowhere.
      await assert.rejects(join(ids.b, 4), (e) => /exceeds/.test(e.message));
      const pair = await join(ids.a, 2);
      const single = await join(ids.b, 1);
      const offered = async (user, id) => {
        const { rows } = await owner.query(
          "select i.label from private.waitlist_entries w join public.booking_items i on i.booking_id=w.booking_id where w.id=$1 order by 1",
          [id],
        );
        return rows.map((row) => row.label);
      };
      // One seat free downstairs and one upstairs are not a pair.
      await rpc(ids.other, "reservation", [left.id, true]);
      await rpc(ids.other, "reservation", [balcony.id, true]);
      assert.deepEqual(await offered(ids.a, pair.id), []);
      assert.deepEqual(await offered(ids.b, single.id), ["Left A1"]);
      // Three free on the right: the pair does not take the accessible one,
      // and many people looking at once does not offer anything twice.
      await Promise.all([
        rpc(ids.other, "reservation", [right.id, true]),
        ...Array.from({ length: 6 }, () => look(event)),
      ]);
      assert.deepEqual(await offered(ids.a, pair.id), ["Right A2", "Right A3"]);
    },
  );

  await check("a full 600 seat hall with a queue answers fast", async () => {
    const event = await draft();
    await save(event, {
      categories: [
        { id: event.category, name: "Stalls seat", price_minor: 80000 },
        { name: "Balcony seat", price_minor: 50000 },
      ],
      sections: [
        { name: "Stalls", category: 0, rows: 20, columns: 24, aisles: [8, 16] },
        {
          name: "Balcony",
          category: 1,
          level: "balcony",
          rows: 5,
          columns: 24,
        },
      ],
    });
    await publish(event);
    const { seats, categories } = await look(event);
    const people = Array.from({ length: 80 }, () => randomUUID());
    await owner.query(
      "insert into auth.users(id,email_confirmed_at) select unnest($1::uuid[]),now()",
      [people],
    );
    for (let from = 0; from < seats.length; from += 20)
      await hold(
        people[from / 20],
        event.session,
        seats.slice(from, from + 20).map((s) => s.id),
      );
    for (const [i, user] of people.entries())
      await rpc(user, "join_waitlist", [
        event.session,
        categories[i % 2].id,
        2,
      ]);
    const times = [];
    for (let i = 0; i < 9; i++) {
      const start = performance.now();
      const { seats: now } = await look(event);
      times.push(performance.now() - start);
      assert.ok(now.every((s) => !s.available));
    }
    const middle = times.sort((a, b) => a - b)[4];
    console.log(
      `     600 seats taken, 80 people waiting: ${middle.toFixed(0)} ms, connection included`,
    );
    assert.ok(middle < 400, `${middle} ms`);
  });
}

/** Data made before the migration, in a database of its own. */
export async function verifySeatingUpgrade(context) {
  const { owner, rpc, as, ids, hold, check, prepare } = context;
  const files = readdirSync("supabase/migrations").sort();
  await prepare(owner, files[files.indexOf(migration) - 1]);
  await owner.query(
    "insert into auth.users(id,email_confirmed_at) select unnest($1::uuid[]),now()",
    [Object.values(ids)],
  );
  await owner.query(
    "insert into public.user_roles(user_id,role) values($1,'admin')",
    [ids.admin],
  );
  const [application] = await as(
    ids.host,
    "select * from public.submit_host_application('Demo host','demo@example.com','+8801712345678','We organize music and cultural events in Dhaka.')",
  );
  await as(
    ids.admin,
    "select public.review_host_application($1,'approved',null)",
    [application.id],
  );
  const { one, draft, version, save, publish, look } = stage(context);
  const event = await draft({ category: "concert" });
  await rpc(ids.host, "assign_seating", [
    event.id,
    await version(event),
    event.category,
    4,
    6,
  ]);
  await publish(event);
  const before = await look(event);
  const paid = await hold(
    ids.a,
    event.session,
    before.seats.slice(0, 4).map((s) => s.id),
  );
  const attempt = await rpc(ids.a, "begin_demo_payment", [
    paid.id,
    randomUUID(),
    paid.quote_version,
    paid.refund_policy.id,
  ]);
  await rpc(
    null,
    "record_demo_callback",
    [
      randomUUID(),
      attempt.id,
      paid.id,
      attempt.amount_minor,
      "BDT",
      "succeeded",
    ],
    "service_role",
  );
  const rest = await hold(
    ids.a,
    event.session,
    before.seats.slice(4).map((s) => s.id),
  );
  const waiting = await rpc(ids.b, "join_waitlist", [
    event.session,
    event.category,
    2,
  ]);
  const tickets = await rpc(ids.a, "booking_tickets", [paid.id]);
  const full = await look(event);

  await owner.query(readFileSync(`supabase/migrations/${migration}`, "utf8"));

  await check("an upgraded event looks the same to an old client", async () => {
    const now = await look(event);
    assert.deepEqual(now.seats, full.seats);
    assert.deepEqual(now.categories, full.categories);
    assert.deepEqual(now.sections, [
      { name: "Main", level: "floor", beside: false, aisles: null },
    ]);
    assert.deepEqual(await rpc(ids.a, "booking_tickets", [paid.id]), tickets);
  });
  await check(
    "an upgraded event still queues, sells and checks in",
    async () => {
      await rpc(ids.a, "reservation", [rest.id, true]);
      const { rows } = await owner.query(
        "select i.label from private.waitlist_entries w join public.booking_items i on i.booking_id=w.booking_id where w.id=$1 order by 1",
        [waiting.id],
      );
      assert.deepEqual(
        rows.map((row) => row.label),
        ["Main A5", "Main A6"],
      );
      const seat = before.seats.find((s) => s.label === "D6").id;
      const results = await Promise.allSettled([
        hold(ids.a, event.session, [seat]),
        hold(ids.b, event.session, [seat]),
      ]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      const seen = await rpc(ids.host, "check_in_ticket", [
        event.id,
        event.session,
        tickets[0].code,
      ]);
      assert.equal(seen.status, "accepted");
      assert.equal(seen.label, tickets[0].label);
    },
  );
  await check("an upgraded hall with bookings cannot be replaced", async () => {
    await assert.rejects(save(event, theatre(event)), conflict);
    const { n } = await one(
      "select count(*)::int n from public.event_seats where event_id=$1",
      [event.id],
    );
    assert.equal(n, 24);
  });
  await check(
    "a hall from before without bookings can be replaced",
    async () => {
      const other = await draft();
      await rpc(ids.host, "assign_seating", [
        other.id,
        await version(other),
        other.category,
        2,
        3,
      ]);
      const saved = await save(other, theatre(other));
      assert.equal(saved.sections.length, 2);
    },
  );
}
