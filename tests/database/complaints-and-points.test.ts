import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { code, functionRights, openWorld, type World } from "../support/world";

// F19 and F23, docs/complaints-and-points.md, on embedded PostgreSQL. Two
// checkouts at the same moment are in tests/native/points.mjs.
type Complaint = {
  id: string;
  number: number;
  state: string;
  outcome: string | null;
  note: string | null;
  may_pass_on?: boolean;
  own?: boolean;
  messages: { author: string; body: string }[];
};
type Points = {
  balance: number;
  expires_at: string | null;
  entries: { kind: string; points: number }[];
};
type Quote = {
  id: string;
  quote_version: number;
  discount_minor: number;
  total_minor: number;
  promo_code: string | null;
  refund_policy: { id: string };
  points: { used: number; most: number; earns: number };
};
type Attempt = { id: string; amount_minor: number };
const says = (message: string) =>
  expect.objectContaining({
    code: "PT409",
    message: expect.stringContaining(message),
  });

let w: World;
beforeAll(async () => {
  w = await openWorld();
});
afterAll(async () => {
  await w?.db.close();
});
async function newCustomer() {
  const id = crypto.randomUUID();
  await w.all(
    "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
    [id, `${id}@example.test`],
  );
  return id;
}
/** Changes what nobody can change, to let time pass. */
const timeTravel = (sql: string, values: unknown[]) =>
  w.db.transaction(async (tx) => {
    await tx.exec("set local session_replication_role=replica");
    await tx.query(sql, values);
  });

describe("complaints about a booking", () => {
  async function complaint(host = w.id.host) {
    const booking = await w.buy(w.id.nusrat, await w.show({ host }), {
      tickets: [[0, 1]],
    });
    const opened = await w.call<Complaint>(w.id.nusrat, "open_complaint", [
      booking.id,
      "event",
      "  The hall was closed.  ",
    ]);
    return { booking, id: opened.id, opened };
  }
  const go = (id: string, action: string, words: string | null = null) =>
    w.call<Complaint>(w.id.nusrat, "continue_complaint", [id, action, words]);
  const answer = (id: string, host = w.id.host) =>
    w.call<Complaint>(host, "answer_complaint", [
      id,
      "The side door was open.",
    ]);
  const decide = (id: string, admin = w.id.admin) =>
    w.call<Complaint>(admin, "decide_complaint", [
      id,
      "accepted",
      "The organizer was wrong.",
    ]);

  it("goes from the host to an administrator, who closes it for good", async () => {
    const { booking, id, opened } = await complaint();
    expect(opened).toMatchObject({
      state: "open",
      messages: [{ author: "buyer", body: "The hall was closed." }],
    });
    await expect(
      w.call(w.id.nusrat, "open_complaint", [booking.id, "other", "Again"]),
    ).rejects.toEqual(says("already has an open complaint"));
    expect((await answer(id)).state).toBe("answered");
    expect((await go(id, "reply", "It was not.")).state).toBe("open");
    await answer(id);
    await expect(decide(id)).rejects.toEqual(code("P0002"));
    expect((await go(id, "pass_on")).state).toBe("passed_on");
    await expect(answer(id)).rejects.toEqual(says("not waiting"));

    const queue = await w.call<Complaint[]>(w.id.admin, "complaint_queue", [
      "waiting",
      1,
    ]);
    expect(queue.find((one) => one.id === id)?.messages).toHaveLength(4);
    expect(await decide(id)).toMatchObject({
      state: "closed",
      outcome: "accepted",
      note: "The organizer was wrong.",
    });
    // Nothing changes it now, not even somebody who can write to the tables.
    await expect(decide(id)).rejects.toEqual(says("already closed"));
    for (const sql of [
      "update private.complaints set outcome='rejected' where id=$1",
      "delete from private.complaint_messages where complaint_id=$1",
      "insert into private.complaint_messages(complaint_id,author,body) values($1,'host','x')",
    ])
      await expect(w.all(sql, [id]), sql).rejects.toEqual(says("never change"));
    // A notice for each answer and for the outcome.
    const notices = await w.all(
      "select 1 from private.notification_jobs where kind='complaint' and recipient=$1 and booking_id=$2",
      [w.id.nusrat, booking.id],
    );
    expect(notices).toHaveLength(3);
    // The booking is as it was, and may have another complaint.
    expect((await w.care(w.id.nusrat, booking)).options[0].eligible).toBe(true);
    await w.call(w.id.nusrat, "open_complaint", [booking.id, "refund", "New"]);
  });

  it("can be passed on without an answer after three days, not before", async () => {
    const { id } = await complaint();
    const waited = (time: string) =>
      timeTravel(
        "update private.complaints set waiting_since=now()-$2::interval where id=$1",
        [id, time],
      );
    await waited("2 days 23 hours");
    await expect(go(id, "pass_on")).rejects.toEqual(says("3 days"));
    await waited("3 days");
    expect((await go(id, "pass_on")).state).toBe("passed_on");
  });

  it("shows nothing to anybody else, and no address to the host", async () => {
    const { booking, id } = await complaint();
    for (const [who, refusal] of [
      [w.id.arif, "P0002"],
      [w.id.rival, "P0002"],
      [null, "42501"],
    ] as const) {
      await expect(
        w.call(who, "booking_complaints", [booking.id]),
      ).rejects.toEqual(code(refusal));
      await expect(
        w.call(who, "continue_complaint", [id, "pass_on", null]),
      ).rejects.toEqual(code(refusal));
    }
    await expect(answer(id, w.id.rival)).rejects.toEqual(code("P0002"));
    await expect(answer(id, w.id.arif)).rejects.toEqual(code("42501"));
    await expect(decide(id, w.id.host)).rejects.toEqual(code("42501"));
    const seen = async (host: string) =>
      JSON.stringify(await w.call(host, "host_complaints", [1]));
    expect(await seen(w.id.host)).toContain(id);
    expect(await seen(w.id.host)).not.toMatch(/@|booking_id/);
    expect(await seen(w.id.rival)).not.toContain(id);

    // An administrator who is the host leaves it to another one.
    await w.all("insert into public.user_roles values($1,'admin')", [
      w.id.rival,
    ]);
    const own = await complaint(w.id.rival);
    await answer(own.id, w.id.rival);
    await go(own.id, "pass_on");
    await expect(decide(own.id, w.id.rival)).rejects.toEqual(
      says("Another administrator"),
    );
    await decide(own.id);
  });
});

describe("loyalty points", () => {
  const points = (who: string) => w.call<Points>(who, "my_points", [1]);
  const kinds = async (who: string) =>
    (await points(who)).entries.map(({ kind, points }) => [kind, points]);
  const hold = async (who: string, price: number, quantity = 1) => {
    const event = await w.show({ tickets: [["Floor", price, 100]] });
    return (await w.hold(who, event, {
      tickets: [[0, quantity]],
    })) as unknown as Quote;
  };
  const use = (who: string, { id }: { id: string }, count: number) =>
    w.call<Quote>(who, "apply_checkout_points", [id, count]);
  const start = (who: string, quote: Quote) =>
    w.call<Attempt>(who, "begin_demo_payment", [
      quote.id,
      crypto.randomUUID(),
      quote.quote_version,
      quote.refund_policy.id,
    ]);
  const end = (
    quote: Quote,
    attempt: Attempt,
    outcome = "succeeded",
    reference = crypto.randomUUID(),
  ) =>
    w.service("record_demo_callback", [
      reference,
      attempt.id,
      quote.id,
      attempt.amount_minor,
      "BDT",
      outcome,
    ]);
  async function buy(who: string, price: number, quantity = 1, count = 0) {
    let quote = await hold(who, price, quantity);
    if (count) quote = await use(who, quote, count);
    await end(quote, await start(who, quote));
    return quote;
  }

  it("are earned once for a purchase, however often its result comes", async () => {
    const who = await newCustomer();
    const quote = await hold(who, 25990, 2);
    expect(quote.points).toMatchObject({ used: 0, most: 0, earns: 5 });
    const attempt = await start(who, quote);
    const reference = crypto.randomUUID();
    await end(quote, attempt, "succeeded", reference);
    await end(quote, attempt, "succeeded", reference);
    await end(quote, attempt);
    expect(await kinds(who)).toEqual([["earned", 5]]);
    // Under 100 BDT there is no point, and no row about it.
    await buy(who, 9999);
    expect(await points(who)).toMatchObject({ balance: 5 });
    await expect(
      w.all("update private.point_entries set points=9 where customer_id=$1", [
        who,
      ]),
    ).rejects.toEqual(says("never changes"));
  });

  it("pay for no more than the balance and half of the price", async () => {
    const who = await newCustomer();
    await buy(who, 100000);
    const large = await hold(who, 50000);
    await expect(use(who, large, 11)).rejects.toEqual(says("at most 10"));
    const small = await hold(who, 1500);
    await expect(use(who, small, 8)).rejects.toEqual(says("at most 7"));
    expect(await use(who, small, 7)).toMatchObject({
      discount_minor: 700,
      total_minor: 800,
      quote_version: 2,
      points: { used: 7, earns: 0 },
    });
    // A code takes the place of points, and points that of a code.
    const event = await w.show({ tickets: [["Floor", 20000, 10]] });
    await w.promo(event, "percent", 10);
    const both = (await w.hold(who, event, {
      tickets: [[0, 1]],
    })) as unknown as Quote;
    await use(who, both, 5);
    expect(
      await w.call(who, "apply_checkout_promo", [both.id, "SAVE"]),
    ).toMatchObject({
      promo_code: "SAVE",
      discount_minor: 2000,
      points: { used: 0 },
    });
    expect(await use(who, both, 10)).toMatchObject({
      promo_code: null,
      discount_minor: 1000,
    });
    await expect(use(w.id.arif, both, 1)).rejects.toEqual(code("P0002"));
  });

  it("are held by a pending payment and free again when it fails", async () => {
    const who = await newCustomer();
    await buy(who, 100000);
    const first = await use(who, await hold(who, 50000), 8);
    const second = await use(who, await hold(who, 50000), 8);
    const attempt = await start(who, first);
    expect((await points(who)).balance).toBe(2);
    await expect(start(who, second)).rejects.toEqual(says("at most 2"));
    await end(first, attempt, "failed");
    expect((await points(who)).balance).toBe(10);
    // The same for one that runs out.
    const late = await start(who, first);
    await timeTravel(
      "update public.payment_attempts set expires_at=now() where id=$1",
      [late.id],
    );
    expect((await points(who)).balance).toBe(10);
    await end(second, await start(who, second));
    expect(await kinds(who)).toEqual([
      ["earned", 4],
      ["used", -8],
      ["earned", 10],
    ]);
  });

  it("follow a refund in parts, and the last part brings back the rest", async () => {
    const who = await newCustomer();
    await buy(who, 100000);
    // Three tickets of 100 BDT, less 10 points: 290 BDT, which earn 2.
    const booking = await buy(who, 10000, 3, 10);
    expect((await points(who)).balance).toBe(2);
    // The organizer cancels, so every taka comes back.
    await timeTravel(
      "update public.event_sessions s set canceled_at=now() from public.bookings b where b.session_id=s.id and b.id=$1",
      [booking.id],
    );
    const [one] = (await w.care(who, booking)).options;
    const failed = await w.refund(who, booking, [one]);
    await w.settle(failed, "failed");
    expect((await points(who)).balance).toBe(2);
    await w.settle(await w.refund(who, booking, [one]), "succeeded");
    // A third of 10 comes back; a third of 2 is less than a whole point.
    expect((await kinds(who))[0]).toEqual(["returned", 3]);
    await w.settle(await w.refund(who, booking), "succeeded");
    expect((await kinds(who)).slice(0, 2).sort()).toEqual([
      ["returned", 7],
      ["taken_back", -2],
    ]);
    expect((await points(who)).balance).toBe(10);
  });

  it("can fall below zero, and are of no use until they are above it", async () => {
    const who = await newCustomer();
    const first = await buy(who, 100000);
    await buy(who, 5000, 1, 10);
    await timeTravel(
      "update public.event_sessions s set canceled_at=now() from public.bookings b where b.session_id=s.id and b.id=$1",
      [first.id],
    );
    await w.settle(await w.refund(who, first), "succeeded");
    expect((await points(who)).balance).toBe(-10);
    await expect(use(who, await hold(who, 50000), 1)).rejects.toEqual(
      says("at most 0"),
    );
  });

  it("expire a year after they were last earned or used", async () => {
    const who = await newCustomer();
    await buy(who, 100000);
    const age = (time: string) =>
      timeTravel(
        "update private.point_entries set created_at=now()-$2::interval where customer_id=$1",
        [who, time],
      );
    await age("11 months 27 days");
    expect((await points(who)).balance).toBe(10);
    await age("12 months 1 day");
    const gone = await points(who);
    expect(gone.balance).toBe(0);
    expect(gone.entries).toHaveLength(1);
    expect(Date.parse(gone.expires_at!)).toBeLessThan(Date.now());
    const quote = await hold(who, 50000);
    await expect(use(who, quote, 1)).rejects.toEqual(says("at most 0"));
    // The next purchase writes it down, and its own points stay.
    await end(quote, await start(who, quote));
    expect(await kinds(who)).toEqual([
      ["earned", 5],
      ["expired", -10],
      ["earned", 10],
    ]);
    expect((await points(who)).balance).toBe(5);
  });
});

it("opens only what is meant to be opened", async () => {
  const mine =
    /complaint|points|point_rules|pass_on|answer_time|require_host|tell_buyer/;
  const open = (await functionRights(w)).filter(
    (fn) => mine.test(fn.name) && (fn.anon || fn.service || fn.signed_in),
  );
  expect(open.filter((fn) => fn.anon || fn.service)).toEqual([]);
  expect(
    [
      ...new Set(open.map((fn) => fn.name.replace(/^private\.|\(.*/g, ""))),
    ].sort(),
  ).toEqual([
    "answer_complaint",
    "apply_checkout_points",
    "booking_complaints",
    "complaint_queue",
    "continue_complaint",
    "decide_complaint",
    "host_complaints",
    "my_points",
    "open_complaint",
    "point_rules",
  ]);
  const { rows } = await w.db.query(
    "select has_table_privilege('authenticated',t,'select') or has_table_privilege('service_role',t,'select') as open from unnest(array['private.complaints','private.complaint_messages','private.point_entries','private.point_rules']) t",
  );
  expect(rows).toEqual(Array(4).fill({ open: false }));
});
