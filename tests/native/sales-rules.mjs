import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** Two approvals for one hall and two purchases by one customer, each on a
    connection of its own, so that the two really run at once. */
export async function verifySalesRules({ owner, as, ids, hold, check }) {
  const one = async (sql, values) => (await owner.query(sql, values)).rows[0];
  const event = async (user, fn, args) =>
    (
      await as(
        user,
        `select * from public.${fn}(${args.map((_, i) => `$${i + 1}`)})`,
        args,
      )
    )[0];
  const draft = (host, venue, day) =>
    event(host, "save_event", [
      null,
      null,
      JSON.stringify({
        title: "Same hall",
        description: "An evening.",
        category: "other",
        venue_name: venue,
        address: "Dhanmondi",
        city: "Dhaka",
        hall: "Hall 2",
        starts_at: `2099-11-${day}T14:00:00+06:00`,
        ends_at: `2099-11-${day}T16:00:00+06:00`,
        ticket_name: "Entry",
        price_minor: 10000,
        capacity: 50,
      }),
    ]);
  const move = (user, { id, version }, action) =>
    event(user, "transition_event", [id, version, action, null]);
  const split = (results) => ({
    done: results.filter(({ status }) => status === "fulfilled"),
    refused: results
      .filter(({ status }) => status === "rejected")
      .map(({ reason }) => reason),
  });

  await check(
    "halls: two approvals for one hall at once cannot both pass",
    async () => {
      for (let round = 0; round < 10; round++) {
        const venue = `House ${randomUUID()}`;
        const waiting = [];
        for (const host of [ids.host, ids.other])
          waiting.push(
            await move(host, await draft(host, venue, 10), "submit"),
          );
        const { done, refused } = split(
          await Promise.allSettled(
            waiting.map((event) => move(ids.admin, event, "publish")),
          ),
        );
        assert.equal(done.length, 1);
        assert.equal(refused.length, 1);
        assert.equal(refused[0].code, "PT409");
        assert.match(refused[0].message, /^Hall conflict/);
      }
    },
  );

  await check(
    "halls: an approval waits for the one before it, and then sees it",
    async () => {
      const venue = `House ${randomUUID()}`;
      const waiting = [];
      for (const host of [ids.host, ids.other])
        waiting.push(await move(host, await draft(host, venue, 11), "submit"));
      // The first is approved, and not committed yet.
      await owner.query("begin");
      await owner.query("select set_config('request.jwt.claim.sub',$1,true)", [
        ids.admin,
      ]);
      await owner.query(
        "select private.transition_event($1,$2,'publish',null)",
        [waiting[0].id, waiting[0].version],
      );
      let settled = false;
      const later = Promise.allSettled([
        move(ids.admin, waiting[1], "publish"),
      ]).finally(() => (settled = true));
      await new Promise((resolve) => setTimeout(resolve, 400));
      assert.equal(settled, false);
      await owner.query("commit");
      assert.match(split(await later).refused[0].message, /^Hall conflict/);
    },
  );

  await check(
    "sales: two purchases by one customer at once stay within the limit",
    async () => {
      for (let round = 0; round < 10; round++) {
        const event = await one(
          "insert into public.events(host_id,title,category,organizer_name,status,customer_limit) values($1,'Limited','concert','Demo host','published',4) returning id",
          [ids.host],
        );
        const sessions = [];
        for (const day of [20, 21])
          sessions.push(
            (
              await one(
                "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,$2,$3) returning id",
                [event.id, `2099-10-${day}T06:00Z`, `2099-10-${day}T08:00Z`],
              )
            ).id,
          );
        const category = await one(
          "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',20000,100) returning id",
          [event.id],
        );
        // Odd rounds buy for two showtimes: the limit counts both.
        const { done, refused } = split(
          await Promise.allSettled(
            [0, round % 2].map((session) =>
              hold(
                ids.a,
                sessions[session],
                [],
                [{ category_id: category.id, quantity: 3 }],
              ),
            ),
          ),
        );
        assert.equal(done.length, 1);
        assert.equal(refused.length, 1);
        assert.equal(refused[0].code, "PT409");
        assert.match(refused[0].message, /over the limit/);
      }
    },
  );
}
