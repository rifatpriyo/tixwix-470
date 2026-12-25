import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  code,
  functionRights,
  migrations,
  openWorld,
  type Bought,
  type Show,
  type World,
} from "../support/world";

// F25, docs/host-payouts.md, on embedded PostgreSQL. Two requests at the same
// moment need two connections: they are in tests/native/payouts.mjs.
const latest = "20261229090000_host_payouts.sql";
type Figures = {
  sales_minor: number;
  refunds_minor: number;
  fee_minor: number;
  amount_minor: number;
};
const parts = [
  "payable",
  "waiting",
  "canceled",
  "requested",
  "approved",
] as const;
type Payout = Figures & {
  id: string;
  state: "requested" | "approved" | "rejected";
  fee_percent: number;
  decided_at: string | null;
  reference: string | null;
  note: string | null;
};
type Earnings = {
  fee_percent: number;
  totals: Figures;
  parts: Record<(typeof parts)[number], Figures>;
  payouts: Payout[];
};
type Settlement = Payout & { own: boolean; organizer_name: string };
const says = (message: string) =>
  expect.objectContaining({
    code: "PT409",
    message: expect.stringContaining(message),
  });
const nothing = "nothing to pay out";

describe("earnings and payouts, on embedded PostgreSQL", () => {
  let w: World;
  let hosts = 0;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  /** A host of their own for each test, with a balance that starts at zero. */
  async function newHost() {
    const id = crypto.randomUUID();
    await w.all(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [id, `payouts-${++hosts}@example.test`],
    );
    await w.all(
      "insert into public.user_roles(user_id,role) values($1,'host')",
      [id],
    );
    await w.approve(id);
    return id;
  }
  const show = (host: string, more: Parameters<World["show"]>[0] = {}) =>
    w.show({ host, tickets: [["Floor", 10000, 100]], ...more });
  const buy = (event: Show, quantity: number, more: object = {}) =>
    w.buy(w.id.nusrat, event, { tickets: [[0, quantity]], ...more });
  const over = (event: Show, session = 0) =>
    w.setTimes(event, session, "-3 hours", "-1 minute");
  const request = (host: string) => w.call<Payout>(host, "request_payout", []);
  const decide = (
    { id }: { id: string },
    action = "approve",
    words: string | null = "BANK-1",
    admin = w.id.admin,
  ) => w.call<Settlement>(admin, "decide_payout", [id, action, words]);
  const queue = (list: string, who = w.id.admin) =>
    w.call<Settlement[]>(who, "settlement_queue", [list, 1]);
  /** Every answer has to add up. */
  async function earnings(host: string) {
    const answer = await w.call<Earnings>(host, "host_earnings", [1]);
    const add = (name: keyof Figures) =>
      parts.reduce((sum, part) => sum + answer.parts[part][name], 0);
    for (const name of Object.keys(answer.totals) as (keyof Figures)[])
      expect([name, add(name)]).toEqual([name, answer.totals[name]]);
    for (const one of [answer.totals, ...Object.values(answer.parts)])
      expect(one.amount_minor).toBe(
        one.sales_minor - one.refunds_minor - one.fee_minor,
      );
    const { rows } = await w.db.query<{ sales: number; refunds: number }>(
      `select coalesce(sum(amount_minor) filter (where kind='sale'),0)::int sales,
        -coalesce(sum(amount_minor) filter (where kind='refund'),0)::int refunds
      from private.report_movements($1,null,null,'-infinity','infinity')`,
      [host],
    );
    // The same money as in the host's report.
    expect([answer.totals.sales_minor, answer.totals.refunds_minor]).toEqual([
      rows[0].sales,
      rows[0].refunds,
    ]);
    return answer;
  }
  const amounts = async (host: string) => {
    const answer = await earnings(host);
    return Object.fromEntries(
      parts.map((part) => [part, answer.parts[part].amount_minor]),
    );
  };
  const refund = async (booking: Bought, count: number) =>
    w.refund(w.id.nusrat, booking, booking.tickets.slice(0, count));

  it("starts with nothing", async () => {
    const host = await newHost();
    const answer = await earnings(host);
    expect(answer).toMatchObject({
      fee_percent: 5,
      totals: { sales_minor: 0, refunds_minor: 0, fee_minor: 0 },
      payouts: [],
    });
    await expect(request(host)).rejects.toEqual(says(nothing));
  });

  it("pays once the session is over, less five percent", async () => {
    const host = await newHost();
    const event = await show(host, {
      sessions: [
        ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
        ["2099-12-21T13:00:00Z", null],
      ],
    });
    await buy(event, 3);
    await buy(event, 1, { session: 1 });
    expect(await amounts(host)).toMatchObject({ payable: 0, waiting: 38000 });
    await expect(request(host)).rejects.toEqual(says(nothing));
    // Still going on.
    await w.setTimes(event, 0, "-1 hour", "1 hour");
    expect(await amounts(host)).toMatchObject({ payable: 0, waiting: 38000 });
    await over(event);
    expect((await earnings(host)).parts.payable).toEqual({
      sales_minor: 30000,
      refunds_minor: 0,
      fee_minor: 1500,
      amount_minor: 28500,
    });
    const payout = await request(host);
    expect(payout).toMatchObject({
      state: "requested",
      sales_minor: 30000,
      fee_percent: 5,
      fee_minor: 1500,
      amount_minor: 28500,
    });
    expect(await amounts(host)).toMatchObject({
      payable: 0,
      waiting: 9500,
      requested: 28500,
    });
    // The same money cannot be asked for again, now or after it was paid.
    await expect(request(host)).rejects.toEqual(says(nothing));
    await decide(payout);
    expect(await amounts(host)).toMatchObject({
      payable: 0,
      requested: 0,
      approved: 28500,
    });
    await expect(request(host)).rejects.toEqual(says(nothing));
    // A session without an end is over when it has started.
    await w.setTimes(event, 1, "-1 minute", null);
    expect((await request(host)).amount_minor).toBe(9500);
  });

  it("leaves out a ticket while its refund is in progress", async () => {
    const host = await newHost();
    const event = await show(host);
    const booking = await buy(event, 3);
    const failing = await refund(booking, 1);
    await over(event);
    expect(await amounts(host)).toMatchObject({
      payable: 19000,
      waiting: 9500,
    });
    await w.settle(failing, "uncertain");
    expect(await amounts(host)).toMatchObject({
      payable: 19000,
      waiting: 9500,
    });
    // It failed after all, so the ticket is worth its price again.
    await w.settle(failing, "failed");
    expect(await amounts(host)).toMatchObject({ payable: 28500, waiting: 0 });
  });

  it("pays a sale with its refund, when that came first", async () => {
    const host = await newHost();
    const event = await show(host);
    const booking = await buy(event, 2);
    await w.settle(await refund(booking, 1), "succeeded");
    await over(event);
    const { payable } = (await earnings(host)).parts;
    expect(payable.sales_minor).toBe(20000);
    expect(payable.refunds_minor).toBeGreaterThan(0);
    const payout = await request(host);
    expect(payout.amount_minor).toBe(payable.amount_minor);
    expect(payout.refunds_minor).toBe(payable.refunds_minor);
  });

  it("takes a refund that came after a payout from the next one", async () => {
    const host = await newHost();
    const [first, second] = [await show(host), await show(host)];
    const booking = await buy(first, 2);
    const late = await refund(booking, 1);
    await w.settle(late, "failed");
    const again = await refund(booking, 1);
    await over(first);
    // One ticket is paid out. The other has a refund in progress.
    await decide(await request(host));
    expect(await amounts(host)).toMatchObject({ waiting: 9500, payable: 0 });
    await w.settle(again, "failed");
    await decide(await request(host));
    // Both are paid out now. Then one is paid back after all.
    const [ticket] = booking.tickets;
    await payBack(booking, ticket.id, 8000);
    const answer = await earnings(host);
    expect(answer.parts.payable).toEqual({
      sales_minor: 0,
      refunds_minor: 8000,
      fee_minor: -400,
      amount_minor: -7600,
    });
    // Below zero there is nothing to ask for.
    await expect(request(host)).rejects.toEqual(says(nothing));
    await buy(second, 1);
    await over(second);
    const next = await request(host);
    expect(next).toMatchObject({
      sales_minor: 10000,
      refunds_minor: 8000,
      fee_minor: 100,
      amount_minor: 1900,
    });
    expect((await amounts(host)).payable).toBe(0);
  });

  /** A refund after the event is over. No buyer can start one then, so its rows
      are copied from an earlier one of the same booking. */
  async function payBack(booking: Bought, ticket: string, amount: number) {
    const [{ id }] = await w.all<{ id: string }>(
      `insert into private.refunds select (jsonb_populate_record(r, jsonb_build_object(
          'id', gen_random_uuid(), 'request_key', gen_random_uuid(), 'amount_minor', $2::bigint, 'state', 'succeeded'))).*
        from private.refunds r where r.booking_id=$1 limit 1 returning id`,
      [booking.id, amount],
    );
    await w.all(
      "insert into private.refund_items(refund_id,ticket_id,amount_minor) values($1,$2,$3)",
      [id, ticket, amount],
    );
    await w.all(
      "insert into private.refund_history(refund_id,source,state) values($1,'provider','succeeded')",
      [id],
    );
    await w.all("update public.tickets set status='canceled' where id=$1", [
      ticket,
    ]);
  }

  it("does not pay for a session that was canceled", async () => {
    const host = await newHost();
    const event = await show(host, {
      sessions: [
        ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
        ["2099-12-21T13:00:00Z", "2099-12-21T15:00:00Z"],
      ],
    });
    const booking = await buy(event, 2);
    await buy(event, 1, { session: 1 });
    await cancel(event, 0);
    await over(event);
    await over(event, 1);
    expect(await amounts(host)).toMatchObject({
      canceled: 19000,
      payable: 9500,
      waiting: 0,
    });
    // The buyers get everything back, and the host's balance does not notice.
    await payBackAll(booking);
    expect(await amounts(host)).toMatchObject({ canceled: 0, payable: 9500 });
    expect((await request(host)).amount_minor).toBe(9500);
  });
  const cancel = (event: Show, session: number) =>
    w.db.transaction(async (tx) => {
      await tx.exec("set local session_replication_role=replica");
      await tx.query(
        "update public.event_sessions set canceled_at=now() where id=$1",
        [event.sessions[session]],
      );
    });
  async function payBackAll(booking: Bought) {
    await w.settle(await w.refund(w.id.nusrat, booking), "succeeded");
  }

  it("frees the money of a rejected payout, and keeps the decision", async () => {
    const host = await newHost();
    const event = await show(host);
    await buy(event, 2);
    await over(event);
    const first = await request(host);
    const rejected = await decide(
      first,
      "reject",
      " The bank account is closed. ",
    );
    expect(rejected).toMatchObject({
      state: "rejected",
      note: "The bank account is closed.",
      reference: null,
    });
    expect((await amounts(host)).payable).toBe(19000);
    const second = await request(host);
    expect(second.amount_minor).toBe(19000);
    expect(await decide(second, "approve", "BANK-42")).toMatchObject({
      state: "approved",
      reference: "BANK-42",
      note: null,
    });
    const { payouts } = await earnings(host);
    expect(payouts.map(({ state }) => state)).toEqual(["approved", "rejected"]);
  });

  it("decides once, and nothing changes it afterwards", async () => {
    const host = await newHost();
    const event = await show(host);
    await buy(event, 1);
    await over(event);
    const payout = await request(host);
    await decide(payout);
    for (const action of ["approve", "reject"])
      await expect(decide(payout, action)).rejects.toEqual(
        says("already been decided"),
      );
    // Not even somebody who can write to the table.
    for (const sql of [
      "update private.payouts set amount_minor=1,fee_minor=9999 where id=$1",
      "update private.payouts set state='requested',decided_by=null,decided_at=null,reference=null where id=$1",
      "delete from private.payout_rows where payout_id=$1",
      "delete from private.payouts where id=$1",
    ])
      await expect(w.all(sql, [payout.id]), sql).rejects.toEqual(
        says("never changes"),
      );
  });

  it("lets no earning into two payouts, whoever writes it", async () => {
    const host = await newHost();
    const event = await show(host);
    const { tickets } = await buy(event, 1);
    await over(event);
    await request(host);
    await buy(await show(host), 1);
    const other = await show(host);
    await buy(other, 1);
    await over(other);
    const { id } = await request(host);
    await expect(
      w.all(
        "insert into private.payout_rows(ticket_id,kind,payout_id,amount_minor) values($1,'sale',$2,10000)",
        [tickets[0].id, id],
      ),
    ).rejects.toEqual(code("23505"));
  });

  it("lets nobody decide on their own payout", async () => {
    const host = await newHost();
    await w.all(
      "insert into public.user_roles(user_id,role) values($1,'admin')",
      [host],
    );
    const event = await show(host);
    await buy(event, 1);
    await over(event);
    const payout = await request(host);
    for (const action of ["approve", "reject"])
      await expect(decide(payout, action, "x", host)).rejects.toEqual(
        says("Another administrator"),
      );
    const mine = (list: Settlement[]) =>
      list.find(({ id }) => id === payout.id);
    expect(mine(await queue("requested", host))?.own).toBe(true);
    expect(mine(await queue("requested"))?.own).toBe(false);
    await decide(payout);
    expect(mine(await queue("requested"))).toBeUndefined();
    expect(mine(await queue("decided"))?.state).toBe("approved");
  });

  it("asks for a reference or a note", async () => {
    const host = await newHost();
    const event = await show(host);
    await buy(event, 1);
    await over(event);
    const payout = await request(host);
    for (const [action, words] of [
      ["approve", null],
      ["approve", "  \n"],
      ["approve", "x".repeat(101)],
      ["reject", ""],
      ["reject", "x".repeat(501)],
      ["pay", "BANK-1"],
    ] as const)
      await expect(
        decide(payout, action, words),
        `${action} ${words?.length}`,
      ).rejects.toEqual(code("22023"));
    await expect(decide({ id: crypto.randomUUID() })).rejects.toEqual(
      code("P0002"),
    );
  });

  it("keeps the fee that a payout was made with", async () => {
    const host = await newHost();
    const event = await show(host);
    await buy(event, 1);
    await over(event);
    await decide(await request(host));
    const [{ source }] = await w.all<{ source: string }>(
      "select pg_get_functiondef('private.platform_fee_percent()'::regprocedure) source",
    );
    await w.db.exec(source.replace("select 5", "select 10"));
    try {
      const next = await show(host);
      await buy(next, 1);
      await over(next);
      const answer = await earnings(host);
      expect(answer.fee_percent).toBe(10);
      expect(answer.parts.payable.fee_minor).toBe(1000);
      expect(answer.payouts[0]).toMatchObject({
        fee_percent: 5,
        fee_minor: 500,
      });
      expect(answer.totals.fee_minor).toBe(1500);
    } finally {
      await w.db.exec(source);
    }
  });

  it("counts a promo as the buyer paid it, and rounds to the paisa", async () => {
    const host = await newHost();
    const event = await show(host, { tickets: [["Floor", 9999, 100]] });
    await w.promo(event, "percent", 10);
    await buy(event, 3, { promo: "SAVE" });
    await over(event);
    const { payable } = (await earnings(host)).parts;
    expect(payable.fee_minor).toBe(Math.round(payable.sales_minor * 0.05));
    expect((await request(host)).amount_minor).toBe(payable.amount_minor);
  });

  it("tells every host about their own money only, and others nothing", async () => {
    const [host, rival] = [await newHost(), await newHost()];
    const event = await show(host);
    await buy(event, 1);
    await over(event);
    expect((await earnings(rival)).totals.sales_minor).toBe(0);
    await expect(request(rival)).rejects.toEqual(says(nothing));
    const payout = await request(host);
    expect((await earnings(rival)).payouts).toEqual([]);
    for (const who of [w.id.nusrat, w.id.stranger, w.id.admin, null]) {
      await expect(w.call(who, "host_earnings", [1])).rejects.toEqual(
        code("42501"),
      );
      await expect(w.call(who, "request_payout", [])).rejects.toEqual(
        code("42501"),
      );
    }
    for (const who of [host, rival, w.id.nusrat, w.id.stranger, null]) {
      await expect(
        w.call(who, "settlement_queue", ["requested", 1]),
      ).rejects.toEqual(code("42501"));
      await expect(
        w.call(who, "decide_payout", [payout.id, "approve", "x"]),
      ).rejects.toEqual(code("42501"));
    }
    for (const table of ["payouts", "payout_rows"])
      await expect(
        w.as(host, `select * from private.${table}`),
      ).rejects.toEqual(code("42501"));
  });

  it("changes nothing that was there, and opens only what it should", async () => {
    const other = await openWorld(migrations[migrations.indexOf(latest) - 1]);
    const old = new Map(
      (await functionRights(other)).map((fn) => [fn.name, fn]),
    );
    await other.apply(latest);
    const entry =
      /^(private\.)?(platform_fee_percent|host_earnings|request_payout|settlement_queue|decide_payout)\(/;
    const added = [];
    for (const fn of await functionRights(other)) {
      const then = old.get(fn.name);
      if (then) {
        expect(fn).toEqual(then);
        continue;
      }
      added.push(fn.name);
      const open = entry.test(fn.name);
      expect([fn.name, fn.anon, fn.signed_in, fn.service]).toEqual([
        fn.name,
        false,
        open,
        false,
      ]);
      expect([fn.name, fn.config]).toEqual([fn.name, ['search_path=""']]);
      expect([fn.name, fn.definer]).toEqual([
        fn.name,
        open && fn.name.startsWith("private.") && !/fee_percent/.test(fn.name),
      ]);
    }
    expect(added.filter((name) => entry.test(name))).toHaveLength(10);
    await other.db.close();
  });
});
