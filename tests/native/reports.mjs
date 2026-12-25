import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const figures = [
  "sold",
  "gross_minor",
  "discount_minor",
  "paid_minor",
  "refunded",
  "refunded_minor",
  "net_minor",
  "attended",
];
/** Every part of a report has to add up to its totals. */
function addsUp({ totals, days, categories, sessions }) {
  for (const [part, list] of Object.entries({ days, categories, sessions }))
    for (const name of figures)
      assert.equal(
        list.reduce((sum, one) => sum + (one[name] ?? 0), 0),
        totals[name],
        `${part}: ${name}`,
      );
  assert.equal(totals.paid_minor, totals.gross_minor - totals.discount_minor);
  assert.equal(totals.net_minor, totals.paid_minor - totals.refunded_minor);
  for (const { now } of sessions)
    assert.equal(now.sold + now.held + now.remaining, now.capacity);
}

/** A host reads while people buy, refund and come in, each on a connection of
    their own. */
export async function verifyReports({ owner, rpc, ids, hold, check }) {
  const one = async (sql, values) => (await owner.query(sql, values)).rows[0];
  const event = await one(
    "insert into public.events(host_id,title,category,organizer_name,status) values($1,'Read while it sells','concert','Demo host','published') returning id",
    [ids.host],
  );
  const session = await one(
    "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-10-22T06:00Z','2099-10-22T08:00Z') returning id",
    [event.id],
  );
  const category = await one(
    "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',33333,500) returning id",
    [event.id],
  );
  const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
  const report = () =>
    rpc(ids.host, "host_report", [event.id, null, today, today]);
  const buy = async (person) => {
    const booking = await hold(
      person,
      session.id,
      [],
      [{ category_id: category.id, quantity: 3 }],
    );
    const attempt = await rpc(person, "begin_demo_payment", [
      booking.id,
      randomUUID(),
      booking.quote_version,
      booking.refund_policy.id,
    ]);
    await rpc(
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
    return booking;
  };
  const refundOne = async (person, booking) => {
    const quote = await rpc(person, "booking_care", [booking.id]);
    const option = quote.options.find(({ eligible }) => eligible);
    const refund = await rpc(person, "request_refund", [
      booking.id,
      randomUUID(),
      [option.id],
      quote.mode,
      option.refund_minor,
      quote.schedule?.id ?? null,
    ]);
    await rpc(
      null,
      "record_refund_callback",
      [randomUUID(), refund.id, refund.amount_minor, "BDT", "succeeded"],
      "service_role",
    );
  };

  await check(
    "report: every answer adds up while people buy, refund and come in",
    async () => {
      const people = [];
      for (let i = 0; i < 3; i++) {
        people.push(randomUUID());
        await owner.query(
          "insert into auth.users(id,email_confirmed_at) values($1,now())",
          [people[i]],
        );
      }
      const rounds = 8;
      let busy = true;
      const work = Promise.all(
        people.map(async (person) => {
          for (let round = 0; round < rounds; round++) {
            const booking = await buy(person);
            if (round % 2) await refundOne(person, booking);
            const [, , last] = await rpc(person, "booking_tickets", [
              booking.id,
            ]);
            await rpc(ids.host, "check_in_ticket", [
              event.id,
              session.id,
              last.code,
            ]);
          }
        }),
      ).finally(() => (busy = false));
      const seen = new Set();
      while (busy) {
        const answer = await report();
        addsUp(answer);
        seen.add(JSON.stringify(answer.totals));
      }
      await work;
      // The reports really were read in the middle of it.
      assert.ok(seen.size > 5, `only ${seen.size} different answers`);
      const { totals } = await report();
      assert.deepEqual(
        [totals.sold, totals.refunded, totals.attended],
        [3 * rounds * 3, (3 * rounds) / 2, 3 * rounds],
      );
      assert.equal(totals.gross_minor, totals.sold * 33333);
    },
  );

  await check("report: reading waits for no lock and takes none", async () => {
    await owner.query("begin");
    try {
      await owner.query("select 1 from public.events where id=$1 for update", [
        event.id,
      ]);
      await owner.query(
        "lock table public.bookings, public.tickets in row exclusive mode",
      );
      // It would hang here if it waited.
      addsUp(await report());
      const { n } = await one(
        "select count(*)::int n from pg_proc where proname in ('host_report','host_report_rows','report_movements','report_scope','session_fill') and provolatile <> 's'",
      );
      assert.equal(n, 0);
    } finally {
      await owner.query("rollback");
    }
  });
}
