import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** Guests of a private event who press a button twice, each time on a connection
    of its own, so that the two really run at once. */
export async function verifyPrivateEvents({ owner, rpc, ids, hold, check }) {
  const one = async (sql, values) => (await owner.query(sql, values)).rows[0];
  const soon = () => new Date(Date.now() + 3_600_000).toISOString();
  async function secret(places) {
    const event = await one(
      "insert into public.events(host_id,title,category,organizer_name,status,visibility) values($1,'Members only','concert','Demo host','published','private') returning id",
      [ids.host],
    );
    const session = await one(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-10-23T06:00Z','2099-10-23T08:00Z') returning id",
      [event.id],
    );
    const category = await one(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',20000,$2) returning id",
      [event.id, places],
    );
    return { id: event.id, session: session.id, category: category.id };
  }
  async function person() {
    const id = randomUUID();
    const email = `${id}@example.test`;
    await owner.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [id, email],
    );
    return { id, email };
  }
  const invite = (event, { email }, limit) =>
    rpc(ids.host, "invite_guest", [event.id, email, limit, soon()]);
  const accept = ({ id }, invitation) =>
    rpc(id, "respond_to_invitation", [invitation.id, "accept"]);
  const ask = (event, { id }, quantity) =>
    hold(id, event.session, [], [{ category_id: event.category, quantity }]);
  const split = (results) => ({
    done: results.filter(({ status }) => status === "fulfilled"),
    refused: results
      .filter(({ status }) => status === "rejected")
      .map(({ reason }) => reason),
  });

  await check(
    "private event: a guest who buys twice at once stays within the limit",
    async () => {
      for (let round = 0; round < 5; round++) {
        const event = await secret(100);
        const guest = await person();
        await accept(guest, await invite(event, guest, 4));
        const { done, refused } = split(
          await Promise.allSettled([3, 3].map((n) => ask(event, guest, n))),
        );
        assert.equal(done.length, 1);
        assert.equal(refused.length, 1);
        assert.equal(refused[0].code, "PT409");
        assert.match(refused[0].message, /over your limit/);
        // Many at once: exactly the one place that is left.
        const more = split(
          await Promise.allSettled(
            Array.from({ length: 6 }, () => ask(event, guest, 1)),
          ),
        );
        assert.equal(more.done.length, 1);
        const { n } = await one(
          "select sum(i.quantity)::int n from public.bookings b join public.booking_items i on i.booking_id=b.id where b.event_id=$1 and b.customer_id=$2 and b.state='pending'",
          [event.id, guest.id],
        );
        assert.equal(n, 4);
      }
    },
  );

  await check(
    "private event: invitations sent at once never promise too many places",
    async () => {
      const event = await secret(10);
      const people = [];
      for (let i = 0; i < 6; i++) people.push(await person());
      const { done, refused } = split(
        await Promise.allSettled(people.map((who) => invite(event, who, 4))),
      );
      assert.equal(done.length, 2);
      for (const error of refused) assert.match(error.message, /2 left/);
      const { promised } = await rpc(ids.host, "event_guests", [event.id, 1]);
      assert.equal(promised, 8);
    },
  );

  await check(
    "private event: withdrawing and buying at once cannot both win",
    async () => {
      for (let round = 0; round < 12; round++) {
        const event = await secret(5);
        const guest = await person();
        const invitation = await invite(event, guest, 2);
        await accept(guest, invitation);
        const steps = [
          () => ask(event, guest, 1),
          () => rpc(ids.host, "withdraw_invitation", [invitation.id]),
        ];
        const order = round % 2 ? [1, 0] : [0, 1];
        const results = await Promise.allSettled(order.map((n) => steps[n]()));
        assert.equal(split(results).done.length, 1);
        const { used, state } = (
          await rpc(ids.host, "event_guests", [event.id, 1])
        ).guests[0];
        assert.deepEqual(
          [state, used],
          results[order.indexOf(0)].status === "fulfilled"
            ? ["accepted", 1]
            : ["withdrawn", 0],
        );
      }
    },
  );
}
