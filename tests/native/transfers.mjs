import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** Tickets that change hands while somebody else acts on them. Each pair runs in
    both orders, and the order is forced: a third connection holds the event's
    row until both sides wait for it, one behind the other. */
export async function verifyTransfers({ owner, rpc, ids, hold, check }) {
  const rows = async (sql, values) => (await owner.query(sql, values)).rows;
  const email = (person) => `${person}@transfers.test`;
  const people = {};
  for (const person of ["buyer", "friend", "rival"]) {
    people[person] = randomUUID();
    await owner.query(
      "insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values($1,$2,$3,now())",
      [people[person], email(person), { display_name: person }],
    );
  }
  const { buyer, friend, rival } = people;
  const service = (name, values) => rpc(null, name, values, "service_role");

  const [event] = await rows(
    "insert into public.events(host_id,title,category,organizer_name,status) values($1,'Passed on','concert','Demo host','published') returning id",
    [ids.host],
  );
  const [category] = await rows(
    "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',25000,100) returning id",
    [event.id],
  );
  /** A session of its own with one paid ticket, offered to the friend. */
  async function scene({ offered = true, quantity = 1 } = {}) {
    const [session] = await rows(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-11-22T06:00Z','2099-11-22T08:00Z') returning id",
      [event.id],
    );
    const booking = await hold(
      buyer,
      session.id,
      [],
      [{ category_id: category.id, quantity }],
    );
    const attempt = await rpc(buyer, "begin_demo_payment", [
      booking.id,
      randomUUID(),
      booking.quote_version,
      booking.refund_policy.id,
    ]);
    await service("record_demo_callback", [
      randomUUID(),
      attempt.id,
      booking.id,
      attempt.amount_minor,
      "BDT",
      "succeeded",
    ]);
    const tickets = await rpc(buyer, "booking_tickets", [booking.id]);
    const [ticket] = tickets;
    const offer = offered && (await give(ticket, "friend"));
    return { session: session.id, booking, ticket, tickets, offer };
  }
  const give = (ticket, person, user = buyer) =>
    rpc(user, "offer_ticket", [ticket.id, email(person)]);
  const answer = (user, { offer }, action) =>
    rpc(user, "respond_to_transfer", [offer.id, action]);
  const door = ({ session }, code) =>
    rpc(ids.host, "check_in_ticket", [event.id, session, code]);
  const owned = (user, { ticket }) => rpc(user, "owned_ticket", [ticket.id]);
  const care = ({ booking }) => rpc(buyer, "booking_care", [booking.id]);
  async function refund(at) {
    const quote = await care(at);
    const [option] = quote.options.filter(({ id }) => id === at.ticket.id);
    return [
      at.booking.id,
      randomUUID(),
      [option.id],
      quote.mode,
      option.refund_minor,
      quote.schedule?.id ?? null,
    ];
  }
  async function change({ session }, start) {
    const { sessions } = await rpc(ids.host, "event_operations", [event.id]);
    const { starts_at, ends_at, revision } = sessions.find(
      ({ id }) => id === session,
    );
    return [
      event.id,
      randomUUID(),
      session,
      start ? "reschedule" : "cancel",
      "The hall has no power.",
      start,
      JSON.stringify({ [session]: { starts_at, ends_at, revision } }),
    ];
  }

  /** Until so many connections wait for a lock. */
  async function waiting(count) {
    for (const end = Date.now() + 10000; Date.now() < end;) {
      // Inside a transaction, PostgreSQL would go on showing the first answer.
      await owner.query("select pg_stat_clear_snapshot()");
      const [{ n }] = await rows(
        "select count(*)::int n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'",
      );
      if (n === count) return;
      await new Promise((next) => setTimeout(next, 5));
    }
    throw new Error(`Never saw ${count} connections wait for a lock.`);
  }
  /** Runs calls that all want the event's row, one after the other. */
  async function inOrder(...calls) {
    const results = [];
    await owner.query("begin");
    try {
      await owner.query("select 1 from public.events where id=$1 for update", [
        event.id,
      ]);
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
  /** Who has the ticket, and what became of its offers. */
  const facts = async ({ ticket }) => {
    const [{ holder_id, code }] = await rows(
      "select holder_id, code from public.tickets where id=$1",
      [ticket.id],
    );
    const offers = await rows(
      "select state from private.ticket_transfers where ticket_id=$1 order by created_at",
      [ticket.id],
    );
    const { length } = await rows(
      "select 1 from public.ticket_check_ins where ticket_id=$1",
      [ticket.id],
    );
    return {
      holder: Object.keys(people).find((p) => people[p] === holder_id) ?? null,
      sameCode: code === ticket.code,
      offers: offers.map(({ state }) => state),
      used: length === 1,
    };
  };
  const kept = { holder: null, sameCode: true, used: false };
  const given = {
    holder: "friend",
    sameCode: false,
    used: false,
    offers: ["accepted"],
  };
  const dead = { status: "invalid", reason: "transferred" };

  await check("transfer: accepting against the door, both orders", async () => {
    const at = await scene();
    const [accepted, refused] = await inOrder(
      () => answer(friend, at, "accept"),
      () => door(at, at.ticket.code),
    );
    assert.equal(accepted.value.state, "accepted");
    assert.deepEqual(refused, { value: dead });
    assert.deepEqual(await facts(at), given);
    const { code } = await owned(friend, at);
    assert.equal((await door(at, code)).status, "accepted");

    const other = await scene();
    const [entered, late] = await inOrder(
      () => door(other, other.ticket.code),
      () => answer(friend, other, "accept"),
    );
    assert.equal(entered.value.status, "accepted");
    assert.equal(late.value.state, "closed");
    assert.equal(late.value.ticket_id, null);
    assert.deepEqual(await facts(other), {
      ...kept,
      used: true,
      offers: ["closed"],
    });
  });

  await check(
    "transfer: accepting against taking the offer back, both orders",
    async () => {
      const at = await scene();
      const [accepted, tooLate] = await inOrder(
        () => answer(friend, at, "accept"),
        () => answer(buyer, at, "cancel"),
      );
      assert.equal(accepted.value.state, "accepted");
      assert.equal(tooLate.value.state, "accepted");
      assert.equal(tooLate.value.ticket_id, null);
      assert.deepEqual(await facts(at), given);

      const other = await scene();
      const states = await inOrder(
        () => answer(buyer, other, "cancel"),
        () => answer(friend, other, "accept"),
      );
      assert.deepEqual(
        states.map(({ value }) => value.state),
        ["canceled", "canceled"],
      );
      assert.deepEqual(await facts(other), { ...kept, offers: ["canceled"] });
    },
  );

  await check(
    "transfer: accepting against declining in a second tab, both orders",
    async () => {
      for (const [first, second, state] of [
        ["accept", "decline", "accepted"],
        ["decline", "accept", "declined"],
      ]) {
        const at = await scene();
        const answers = await inOrder(
          () => answer(friend, at, first),
          () => answer(friend, at, second),
        );
        assert.deepEqual(
          answers.map(({ value }) => value.state),
          [state, state],
        );
        assert.deepEqual(
          await facts(at),
          state === "accepted" ? given : { ...kept, offers: ["declined"] },
        );
      }
    },
  );

  await check("transfer: accepting twice changes the code once", async () => {
    const at = await scene();
    const [one, two] = await inOrder(
      () => answer(friend, at, "accept"),
      () => answer(friend, at, "accept"),
    );
    assert.deepEqual(one, two);
    assert.equal(one.value.state, "accepted");
    assert.deepEqual(await facts(at), given);
    const notices = await rows(
      "select title from private.notification_jobs where transfer_id=$1 and title in ('The ticket is yours','Your ticket was accepted') order by title",
      [at.offer.id],
    );
    assert.deepEqual(
      notices.map(({ title }) => title),
      ["The ticket is yours", "Your ticket was accepted"],
    );
  });

  await check("transfer: accepting against a refund, both orders", async () => {
    const at = await scene();
    const args = await refund(at);
    const [accepted, refused] = await inOrder(
      () => answer(friend, at, "accept"),
      () => rpc(buyer, "request_refund", args),
    );
    assert.equal(accepted.value.state, "accepted");
    assert.deepEqual(refused, { error: "PT409" });
    assert.deepEqual(await facts(at), given);
    assert.equal((await owned(friend, at)).status, "valid");

    const other = await scene();
    const again = await refund(other);
    const [paying, late] = await inOrder(
      () => rpc(buyer, "request_refund", again),
      () => answer(friend, other, "accept"),
    );
    assert.equal(paying.value.state, "processing");
    assert.equal(late.value.state, "closed");
    assert.deepEqual(await facts(other), { ...kept, offers: ["closed"] });
    assert.equal((await owned(buyer, other)).status, "refund_pending");
  });

  await check(
    "transfer: accepting against a moved session, both orders",
    async () => {
      const revised = "2099-11-25T06:00:00Z";
      const at = await scene();
      const args = await change(at, revised);
      const [accepted, moved] = await inOrder(
        () => answer(friend, at, "accept"),
        () => rpc(ids.host, "change_schedule", args),
      );
      assert.equal(accepted.value.state, "accepted");
      assert.equal(moved.error, undefined);
      assert.deepEqual(await facts(at), given);
      // Moved after it was accepted: no question, and a code that works.
      const ticket = await owned(friend, at);
      assert.equal(ticket.status, "valid");
      assert.equal(Date.parse(ticket.starts_at), Date.parse(revised));
      assert.equal((await care(at)).schedule, null);
      const notices = await rows(
        "select kind, state, revision from private.notification_jobs where recipient=$1 and session_id=$2 and kind in ('reschedule','reminder') order by kind, revision",
        [friend, at.session],
      );
      assert.deepEqual(notices, [
        { kind: "reminder", state: "suppressed", revision: 0 },
        { kind: "reminder", state: "queued", revision: 1 },
        { kind: "reschedule", state: "queued", revision: 1 },
      ]);
      assert.equal((await door(at, ticket.code)).status, "accepted");

      const other = await scene();
      const again = await change(other, revised);
      const [, late] = await inOrder(
        () => rpc(ids.host, "change_schedule", again),
        () => answer(friend, other, "accept"),
      );
      assert.equal(late.value.state, "closed");
      assert.deepEqual(await facts(other), {
        ...kept,
        sameCode: false,
        offers: ["closed"],
      });
      assert.equal((await owned(buyer, other)).status, "schedule_hold");
      assert.equal((await care(other)).schedule.decision, "pending");
    },
  );

  await check(
    "transfer: accepting against a canceled session, both orders",
    async () => {
      const at = await scene();
      const args = await change(at, null);
      const [accepted, canceled] = await inOrder(
        () => answer(friend, at, "accept"),
        () => rpc(ids.host, "change_schedule", args),
      );
      assert.equal(accepted.value.state, "accepted");
      assert.equal(canceled.error, undefined);
      assert.deepEqual(await facts(at), given);
      assert.equal((await owned(friend, at)).status, "canceled");
      const [option] = (await care(at)).options;
      assert.deepEqual([option.eligible, option.refund_minor], [true, 25000]);

      const other = await scene();
      const again = await change(other, null);
      const [, late] = await inOrder(
        () => rpc(ids.host, "change_schedule", again),
        () => answer(friend, other, "accept"),
      );
      assert.equal(late.value.state, "closed");
      assert.deepEqual(await facts(other), { ...kept, offers: ["closed"] });
    },
  );

  await check(
    "transfer: two offers of one ticket at once leave one",
    async () => {
      for (const [first, second] of [
        ["friend", "rival"],
        ["rival", "friend"],
      ]) {
        const at = await scene({ offered: false });
        const [open, refused] = await inOrder(
          () => give(at.ticket, first),
          () => give(at.ticket, second),
        );
        assert.equal(open.value.to_email, email(first));
        assert.deepEqual(refused, { error: "PT409" });
        assert.deepEqual((await facts(at)).offers, ["pending"]);
      }
      // Pressed twice for the same person: the same offer.
      const at = await scene({ offered: false });
      const [one, two] = await inOrder(
        () => give(at.ticket, "friend"),
        () => give(at.ticket, "friend"),
      );
      assert.deepEqual(one, two);
      assert.deepEqual((await facts(at)).offers, ["pending"]);
    },
  );

  await check(
    "transfer: offering against the door, a refund and an answer, both orders",
    async () => {
      // The offer was asked for while the ticket was still good.
      const used = await scene({ offered: false });
      const [, tooLate] = await inOrder(
        () => door(used, used.ticket.code),
        () => give(used.ticket, "friend"),
      );
      assert.deepEqual(tooLate, { error: "PT409" });
      const open = await scene({ offered: false });
      const [offered, entered] = await inOrder(
        () => give(open.ticket, "friend"),
        () => door(open, open.ticket.code),
      );
      assert.equal(offered.value.state, "pending");
      assert.equal(entered.value.status, "accepted");
      assert.deepEqual((await facts(open)).offers, ["closed"]);

      const repaid = await scene({ offered: false });
      const args = await refund(repaid);
      const [, refused] = await inOrder(
        () => rpc(buyer, "request_refund", args),
        () => give(repaid.ticket, "friend"),
      );
      assert.deepEqual(refused, { error: "PT409" });
      const second = await scene({ offered: false });
      const again = await refund(second);
      const [pending, paying] = await inOrder(
        () => give(second.ticket, "friend"),
        () => rpc(buyer, "request_refund", again),
      );
      assert.equal(pending.value.state, "pending");
      assert.equal(paying.value.state, "processing");
      assert.deepEqual((await facts(second)).offers, ["closed"]);

      // It was accepted while the sender offered it to somebody else.
      const gone = await scene();
      const [accepted, notYours] = await inOrder(
        () => answer(friend, gone, "accept"),
        () => give(gone.ticket, "rival"),
      );
      assert.equal(accepted.value.state, "accepted");
      assert.deepEqual(notYours, { error: "P0002" });
      assert.deepEqual(await facts(gone), given);
      const kept = await scene();
      const [conflict, taken] = await inOrder(
        () => give(kept.ticket, "rival"),
        () => answer(friend, kept, "accept"),
      );
      assert.deepEqual(conflict, { error: "PT409" });
      assert.equal(taken.value.state, "accepted");
      assert.equal(await owned(rival, kept).catch((e) => e.code), "P0002");
    },
  );

  await check(
    "transfer: without a forced order, one ticket lets one person in",
    async () => {
      const at = await scene({ offered: false, quantity: 12 });
      for (const ticket of at.tickets) {
        const offer = await give(ticket, "friend");
        await Promise.all([
          answer(friend, { offer }, "accept"),
          door(at, ticket.code),
          door(at, ticket.code),
        ]);
        const now = await facts({ ticket });
        // Either it was used first, or it went to the friend unused.
        assert.deepEqual(
          now,
          now.used ? { ...kept, used: true, offers: ["closed"] } : given,
        );
        if (!now.used) {
          const { code } = await owned(friend, { ticket });
          assert.equal((await door(at, code)).status, "accepted");
        }
        assert.equal(
          (await door(at, ticket.code)).status === "accepted",
          false,
        );
      }
      const [{ n }] = await rows(
        "select count(*)::int n from public.ticket_check_ins where session_id=$1",
        [at.session],
      );
      assert.equal(n, 12);
    },
  );
}
