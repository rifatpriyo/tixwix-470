import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/** A host who asks for the same money several times at once, and administrators
    who decide at once, each on a connection of their own. */
export async function verifyPayouts({ owner, rpc, ids, hold, check }) {
  const one = async (sql, values) => (await owner.query(sql, values)).rows[0];
  async function newHost() {
    const id = randomUUID();
    await owner.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [id],
    );
    await owner.query(
      "insert into public.user_roles(user_id,role) values($1,'host')",
      [id],
    );
    const application = await one(
      "insert into public.host_applications(applicant_id,organizer_name,contact_email,contact_phone,description,status,reviewed_at) values($1,'Organizer','host@example.com','+8801712345678','We organize community concerts and cultural events.','approved',now()) returning id",
      [id],
    );
    await owner.query(
      "insert into public.host_profiles(user_id,application_id,organizer_name,contact_email,contact_phone,description) values($1,$2,'Organizer','host@example.com','+8801712345678','Community events')",
      [id, application.id],
    );
    return id;
  }
  /** Sells tickets of BDT 100 for an event that is over a moment later. */
  async function earn(host, quantity) {
    const event = await one(
      "insert into public.events(host_id,title,category,organizer_name,status) values($1,'Paid out','concert','Demo host','published') returning id",
      [host],
    );
    const session = await one(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,'2099-10-24T06:00Z','2099-10-24T08:00Z') returning id",
      [event.id],
    );
    const category = await one(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Floor',10000,100) returning id",
      [event.id],
    );
    const booking = await hold(
      ids.a,
      session.id,
      [],
      [{ category_id: category.id, quantity }],
    );
    const attempt = await rpc(ids.a, "begin_demo_payment", [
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
    await owner.query("begin");
    await owner.query("set local session_replication_role=replica");
    await owner.query(
      "update public.event_sessions set starts_at=now()-interval '3 hours',ends_at=now()-interval '1 minute' where id=$1",
      [session.id],
    );
    await owner.query("commit");
  }
  const request = (host) => rpc(host, "request_payout", []);
  const done = (results) =>
    results.filter(({ status }) => status === "fulfilled");
  const refusals = (results) =>
    results
      .filter(({ status }) => status === "rejected")
      .map(({ reason }) => `${reason.code} ${reason.message}`);

  await check(
    "payout: requests at once take the same money only once",
    async () => {
      for (let round = 0; round < 5; round++) {
        const host = await newHost();
        await earn(host, 5);
        await earn(host, 2);
        const results = await Promise.allSettled(
          Array.from({ length: 6 }, () => request(host)),
        );
        assert.equal(done(results).length, 1);
        assert.equal(done(results)[0].value.amount_minor, 66500);
        assert.deepEqual(
          [...new Set(refusals(results))],
          ["PT409 There is nothing to pay out right now."],
        );
        const kept = await one(
          "select count(*)::int rows, count(distinct ticket_id)::int tickets, sum(r.amount_minor)::int total from private.payout_rows r join private.payouts p on p.id=r.payout_id where p.host_id=$1",
          [host],
        );
        assert.deepEqual(kept, { rows: 7, tickets: 7, total: 70000 });
      }
    },
  );

  await check(
    "payout: decisions at once count once, and a rejection frees the money",
    async () => {
      const host = await newHost();
      await earn(host, 3);
      const payout = await request(host);
      const results = await Promise.allSettled(
        ["reject", "reject", "reject"].map((action) =>
          rpc(ids.admin, "decide_payout", [payout.id, action, "Wrong account"]),
        ),
      );
      assert.equal(done(results).length, 1);
      for (const refusal of refusals(results))
        assert.match(refusal, /already been decided/);
      // The next request may come while another one of the same host runs.
      const again = await Promise.allSettled([request(host), request(host)]);
      assert.equal(done(again).length, 1);
      assert.equal(done(again)[0].value.amount_minor, 28500);
    },
  );
}
