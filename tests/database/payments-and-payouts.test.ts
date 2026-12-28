import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { code, openWorld, type Show, type World } from "../support/world";

// Ways to pay, payout accounts, statements and the code of the whole site,
// docs/payments-and-payouts.md, on embedded PostgreSQL.
type Quote = {
  id: string;
  quote_version: number;
  subtotal_minor: number;
  discount_minor: number;
  refund_policy: { id: string };
};
type Payout = {
  id: string;
  state: string;
  sales_minor: number;
  refunds_minor: number;
  fee_minor: number;
  amount_minor: number;
  account: object | null;
  statement: {
    event_title: string;
    tickets: number;
    sales_minor: number;
    refunds_minor: number;
  }[];
};
const says = (message: string, code = "PT409") =>
  expect.objectContaining({ code, message: expect.stringContaining(message) });

let w: World;
beforeAll(async () => {
  w = await openWorld();
});
afterAll(async () => w?.db.close());

const show = (host: string) =>
  w.show({ host, tickets: [["Floor", 100_001, 100]] });
const hold = (event: Show) =>
  w.hold(w.id.nusrat, event, { tickets: [[0, 2]] }) as Promise<Quote>;
const promo = (booking: Quote, name: string) =>
  w.call<Quote>(w.id.nusrat, "apply_checkout_promo", [booking.id, name]);
const over = (event: Show) => w.setTimes(event, 0, "-3 hours", "-1 minute");
const account = (last4 = "4821", provider = "City Bank") => [
  "bank",
  "Demo Host",
  provider,
  last4,
];

it("takes 70% off for SOSB everywhere, but an event's own code wins", async () => {
  const [one, two] = [await show(w.id.host), await show(w.id.rival)];
  for (const event of [one, two])
    expect(await promo(await hold(event), " sosb ")).toMatchObject({
      promo_code: "SOSB",
      subtotal_minor: 200_002,
      discount_minor: 140_001,
    });
  await w.promo(two, "fixed", 5_000, "SOSB");
  expect((await promo(await hold(two), "SOSB")).discount_minor).toBe(5_000);
  expect((await promo(await hold(one), "SOSB")).discount_minor).toBe(140_001);
  // The list of a host never has the code of the whole site.
  expect(await w.call(w.id.host, "list_promos", [one.id])).toEqual([]);
});

it("never gives SOSB and points together", async () => {
  const event = await show(w.id.host);
  await w.buy(w.id.nusrat, event, { tickets: [[0, 20]] });
  const booking = await hold(event);
  const quoted = await w.call<Quote & { points: { used: number } }>(
    w.id.nusrat,
    "apply_checkout_points",
    [booking.id, 5],
  );
  expect(quoted.points.used).toBe(5);
  expect(await promo(booking, "SOSB")).toMatchObject({
    discount_minor: 140_001,
    points: { used: 0 },
  });
});

it("lets only the buyer choose how to pay, on an open attempt", async () => {
  const booking = await hold(await show(w.id.host));
  const attempt = await w.call<{ id: string; method: null }>(
    w.id.nusrat,
    "begin_demo_payment",
    [booking.id, randomUUID(), booking.quote_version, booking.refund_policy.id],
  );
  expect(attempt.method).toBeNull();
  const choose = (who: string | null, method: string) =>
    w.call(who, "choose_payment_method", [booking.id, attempt.id, method]);
  for (const other of [w.id.arif, w.id.host])
    await expect(choose(other, "card_4242")).rejects.toBeTruthy();
  await expect(choose(null, "card_4242")).rejects.toEqual(code("42501"));
  await expect(choose(w.id.nusrat, "4111111111111111")).rejects.toEqual(
    code("23514"),
  );
  expect(await choose(w.id.nusrat, "card_4242")).toMatchObject({
    method: "card_4242",
    state: "pending",
  });
  await w.call(w.id.nusrat, "reservation", [booking.id, true]);
  await expect(choose(w.id.nusrat, "card_0002")).rejects.toEqual(
    says("This payment is closed."),
  );
});

it("keeps the account on a payout, and its statement adds up", async () => {
  const { host, rival, nusrat } = w.id;
  // Everything that other tests sold is not over yet.
  const [one, two] = [await show(host), await show(host)];
  const bought = await w.buy(nusrat, one, { tickets: [[0, 3]] });
  await w.buy(nusrat, two, { tickets: [[0, 1]], promo: "SOSB" });
  await w.settle(
    await w.refund(nusrat, bought, bought.tickets.slice(0, 1)),
    "succeeded",
  );
  await over(one);
  await over(two);
  const due = (
    await w.call<{ parts: { payable: { amount_minor: number } } }>(
      host,
      "host_earnings",
      [1],
    )
  ).parts.payable.amount_minor;
  const request = (amount: number) =>
    w.call<Payout>(host, "request_payout_to_account", [amount]);
  await expect(request(due)).rejects.toEqual(says("Add a payout account"));
  for (const wrong of [
    account("48213"),
    account("482"),
    account("4821", "City Bank 1234 5678 9012"),
  ])
    await expect(w.call(host, "save_payout_account", wrong)).rejects.toEqual(
      code("23514"),
    );
  await w.call(host, "save_payout_account", account());
  await expect(request(due + 1)).rejects.toEqual(says("The amount has"));
  const made = await request(due);

  await w.call(host, "save_payout_account", account("9999"));
  const read = (who: string) =>
    w.call<Payout>(who, "payout_details", [made.id]);
  const payout = await read(host);
  expect(payout.account).toEqual({
    kind: "bank",
    holder: "Demo Host",
    provider: "City Bank",
    last4: "4821",
  });
  expect(payout.statement).toHaveLength(2);
  const sum = (of: "sales_minor" | "refunds_minor" | "tickets") =>
    payout.statement.reduce((total, line) => total + line[of], 0);
  expect(sum("tickets")).toBe(4);
  expect(sum("sales_minor")).toBe(payout.sales_minor);
  expect(sum("refunds_minor")).toBe(payout.refunds_minor);
  expect(payout.refunds_minor).toBeGreaterThan(0);
  expect(sum("sales_minor") - sum("refunds_minor") - payout.fee_minor).toBe(
    payout.amount_minor,
  );
  expect(JSON.stringify(payout)).not.toMatch(/nusrat/i);

  // An administrator sees the same. Another host and a customer get nothing.
  expect((await read(w.id.admin)).statement).toEqual(payout.statement);
  await expect(read(rival)).rejects.toEqual(code("P0002"));
  await expect(read(nusrat)).rejects.toEqual(code("42501"));
  expect(await w.call(rival, "payout_account", [])).toEqual({ account: null });
  for (const who of [host, rival, nusrat])
    await expect(w.call(who, "settlement_summary", [])).rejects.toEqual(
      code("42501"),
    );
  const before = await w.call<object>(w.id.admin, "settlement_summary", []);
  expect(before).toMatchObject({ waiting: 1, waiting_minor: due });
  await w.call(w.id.admin, "decide_payout", [made.id, "approve", "TWP-1"]);
  expect(await w.call(w.id.admin, "settlement_summary", [])).toEqual({
    waiting: 0,
    waiting_minor: 0,
    paid_this_month_minor: due,
    fees_minor: payout.fee_minor,
  });
  expect((await read(host)).statement).toEqual(payout.statement);
});
