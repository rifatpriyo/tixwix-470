import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** One customer who pays for two events at the same moment with the same points,
    each on a connection of its own. */
export async function verifyPoints({ owner, rpc, ids, hold, check }) {
  const one = async (sql, values) => (await owner.query(sql, values)).rows[0];
  async function reserve(price) {
    const event = await one(
      "insert into public.events(host_id,title,category,organizer_name,status) values($1,'Points','concert','Demo host','published') returning id",
      [ids.host],
    );
    const session = await one(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-10-24T06:00Z','2099-10-24T08:00Z') returning id",
      [event.id],
    );
    const category = await one(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',$2,100) returning id",
      [event.id, price],
    );
    return hold(
      ids.b,
      session.id,
      [],
      [{ category_id: category.id, quantity: 1 }],
    );
  }
  const pay = (booking) =>
    rpc(ids.b, "begin_demo_payment", [
      booking.id,
      randomUUID(),
      booking.quote_version,
      booking.refund_policy.id,
    ]);
  const finish = (booking, attempt) =>
    rpc(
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
  const balance = async () => (await rpc(ids.b, "my_points", [1])).balance;

  await check(
    "points: two checkouts at once cannot use the same points",
    async () => {
      for (let round = 0; round < 5; round++) {
        const first = await reserve(100000);
        await finish(first, await pay(first));
        const points = await balance();
        assert.ok(points > 0);
        const quotes = [];
        for (let i = 0; i < 2; i++) {
          const booking = await reserve(1000000);
          quotes.push(
            await rpc(ids.b, "apply_checkout_points", [booking.id, points]),
          );
        }
        const started = await Promise.allSettled(quotes.map(pay));
        const won = started.findIndex(({ status }) => status === "fulfilled");
        const lost = started.filter(({ status }) => status === "rejected");
        assert.equal(lost.length, 1);
        assert.match(lost[0].reason.message, /at most 0 points/);
        assert.equal(await balance(), 0);
        await finish(quotes[won], started[won].value);
        const used = await one(
          "select -sum(points)::int as total from private.point_entries where kind='used' and booking_id=any($1)",
          [quotes.map(({ id }) => id)],
        );
        assert.equal(used.total, points);
      }
    },
  );
}
