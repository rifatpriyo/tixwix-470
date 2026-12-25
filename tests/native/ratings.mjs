import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** Two people who act on one review in the same moment. The order is forced, as in
    transfers.mjs: a third connection holds a row until both sides wait. */
export async function verifyRatings({ owner, rpc, ids, hold, check }) {
  const rows = async (sql, values) => (await owner.query(sql, values)).rows;
  const visitor = randomUUID();
  const reader = randomUUID();
  const second = randomUUID();
  for (const person of [visitor, reader, second])
    await owner.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [person],
    );
  await owner.query(
    "insert into public.user_roles(user_id,role) values($1,'admin')",
    [second],
  );

  /** An event of its own that is over, where the visitor was let in. */
  async function visited() {
    const [event] = await rows(
      "insert into public.events(host_id,title,category,organizer_name,status) values($1,'Reviewed','concert','Demo host','published') returning id",
      [ids.host],
    );
    const [session] = await rows(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-11-22T06:00Z','2099-11-22T08:00Z') returning id",
      [event.id],
    );
    const [category] = await rows(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',25000,100) returning id",
      [event.id],
    );
    const booking = await hold(
      visitor,
      session.id,
      [],
      [{ category_id: category.id, quantity: 1 }],
    );
    const attempt = await rpc(visitor, "begin_demo_payment", [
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
    const [ticket] = await rpc(visitor, "booking_tickets", [booking.id]);
    const { status } = await rpc(ids.host, "check_in_ticket", [
      event.id,
      session.id,
      ticket.code,
    ]);
    assert.equal(status, "accepted");
    // A session with bookings has no other way into the past.
    await owner.query("set session_replication_role=replica");
    await owner.query(
      "update public.event_sessions set starts_at=now()-interval '3 hours', ends_at=now()-interval '1 hour' where id=$1",
      [session.id],
    );
    await owner.query("set session_replication_role=origin");
    return event.id;
  }
  const save = (event, stars, body) =>
    rpc(visitor, "save_rating", [event, stars, body]);
  const decide = (admin, id, version, action, note = "") =>
    rpc(admin, "decide_rating", [id, version, action, note]);
  const report = (id) => rpc(reader, "report_rating", [id, "offensive", ""]);
  const stored = async (event) => {
    const [row, ...more] = await rows(
      "select id, stars, body, version, hidden_reason, decided_version from private.ratings where event_id=$1",
      [event],
    );
    assert.equal(more.length, 0);
    return row;
  };
  const decisions = async (id) =>
    (
      await rows(
        "select action, version, body from private.rating_decisions where rating_id=$1 order by id",
        [id],
      )
    ).map(({ action, version, body }) => `${action} ${version} ${body}`);

  /** Until so many connections wait for a lock. */
  async function waiting(count) {
    for (const end = Date.now() + 10000; Date.now() < end;) {
      await owner.query("select pg_stat_clear_snapshot()");
      const [{ n }] = await rows(
        "select count(*)::int n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'",
      );
      if (n === count) return;
      await new Promise((next) => setTimeout(next, 5));
    }
    throw new Error(`Never saw ${count} connections wait for a lock.`);
  }
  async function inOrder(gate, id, ...calls) {
    const results = [];
    await owner.query("begin");
    try {
      await owner.query(`select 1 from ${gate} where id=$1 for update`, [id]);
      for (const [i, call] of calls.entries()) {
        results.push(
          call().then(
            (value) => ({ value }),
            (error) => ({ error: error.code ?? error }),
          ),
        );
        await waiting(i + 1);
      }
    } finally {
      await owner.query("commit");
    }
    return Promise.all(results);
  }
  /** Both want the review's own row. */
  const onReview = (id, ...calls) => inOrder("private.ratings", id, ...calls);

  await check(
    "review: the first one sent twice at once, both orders",
    async () => {
      // There is no review to lock yet. The first side has written its row and
      // waits for the event, which its foreign key needs. The second side waits
      // for the first, because an event has one review from each person.
      for (const [one, two] of [
        [5, 3],
        [3, 5],
      ]) {
        const event = await visited();
        const [first, last] = await inOrder(
          "public.events",
          event,
          () => save(event, one, "At once."),
          () => save(event, two, "At once."),
        );
        assert.equal(first.value.stars, one);
        assert.equal(last.value.stars, two);
        assert.equal(first.value.id, last.value.id);
        const { stars, version } = await stored(event);
        assert.deepEqual([stars, version], [two, 2]);
      }
      // The same words twice are one review that was never edited.
      const event = await visited();
      const [first, last] = await inOrder(
        "public.events",
        event,
        () => save(event, 4, "Twice."),
        () => save(event, 4, "Twice."),
      );
      assert.deepEqual(last, first);
      assert.equal((await stored(event)).version, 1);
    },
  );

  await check(
    "review: a change against hiding and keeping, both orders",
    async () => {
      for (const action of ["hide", "keep"]) {
        const event = await visited();
        const { id } = await save(event, 1, "Old words.");
        const [changed, refused] = await onReview(
          id,
          () => save(event, 1, "New words."),
          () => decide(ids.admin, id, 1, action, "Rude."),
        );
        assert.equal(changed.value.body, "New words.");
        assert.deepEqual(refused, { error: "PT409" });
        assert.deepEqual(await decisions(id), []);
        assert.equal((await stored(event)).hidden_reason, null);
      }
      const event = await visited();
      const { id } = await save(event, 1, "Old words.");
      const [hidden, changed] = await onReview(
        id,
        () => decide(ids.admin, id, 1, "hide", "Rude."),
        () => save(event, 2, "New words."),
      );
      assert.equal(hidden.value.body, "Old words.");
      // The new words are hidden too, and wait for an administrator.
      assert.equal(changed.value.hidden_reason, "Rude.");
      assert.deepEqual(await decisions(id), ["hide 1 Old words."]);
      const row = await stored(event);
      assert.deepEqual([row.version, row.decided_version], [2, 1]);
      const queue = await rpc(ids.admin, "rating_queue", ["waiting", 1]);
      assert.equal(queue.find((one) => one.id === id)?.body, "New words.");
    },
  );

  await check("review: two administrators decide, both orders", async () => {
    for (const [one, two] of [
      ["hide", "keep"],
      ["keep", "hide"],
      ["hide", "hide"],
    ]) {
      const event = await visited();
      const { id } = await save(event, 1, "Words.");
      await report(id);
      const [first, last] = await onReview(
        id,
        () => decide(ids.admin, id, 1, one, one === "hide" ? "One." : ""),
        () => decide(second, id, 1, two, two === "hide" ? "Two." : ""),
      );
      const reason = one === "hide" ? "One." : null;
      assert.equal(first.value.hidden_reason, reason);
      assert.deepEqual(last, { error: "PT409" });
      assert.equal((await stored(event)).hidden_reason, reason);
      assert.deepEqual(await decisions(id), [`${one} 1 Words.`]);
    }
  });

  await check("review: a report against hiding, both orders", async () => {
    for (const early of [true, false]) {
      const event = await visited();
      const { id } = await save(event, 1, "Words.");
      const sides = [
        () => report(id),
        () => decide(ids.admin, id, 1, "hide", "Rude."),
      ];
      const answers = await onReview(id, ...(early ? sides : sides.reverse()));
      const [reported, hidden] = early ? answers : answers.reverse();
      assert.deepEqual(
        reported,
        early ? { value: { reported: true } } : { error: "P0002" },
      );
      assert.equal(hidden.value.hidden_reason, "Rude.");
      // Nothing is left to decide in either case.
      const queue = await rpc(ids.admin, "rating_queue", ["waiting", 1]);
      assert.ok(!queue.some((one) => one.id === id));
    }
  });
}
