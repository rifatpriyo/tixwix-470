import { expect, test, type Page } from "@playwright/test";
import { apiAs, approveHost, buy, endEvent, refund } from "./api";
import {
  another,
  button,
  fits,
  onlyTheStandIn,
  person,
  seed,
  signIn,
} from "./support";

// What a host earned, asked for and decided on: the site itself on the real
// migrations, on an embedded database. No money moves anywhere.
test.beforeAll(({ request }) => onlyTheStandIn(request));
test.beforeEach(() => test.slow());

const none = {
  sales_minor: 0,
  refunds_minor: 0,
  fee_minor: 0,
  amount_minor: 0,
};
const payable = (page: Page) =>
  page.getByRole("region", { name: "Can be paid now" });

test("a host requests a payout, one is rejected and the next one approved", async ({
  page: host,
  browser,
  request,
}) => {
  const event = await seed(request);
  const buyer = await apiAs(request, person(event, "customer"));
  // Two seats at 500 and two tickets at 250 are 1500. One seat is paid back.
  const bought = await buy(buyer, event.slug, {
    seats: ["A1", "A2"],
    tickets: 2,
  });
  const seat = bought.tickets.find(({ label }) => label === "Main A1")!;
  expect(await refund(buyer, bought.booking, seat.id)).toBe(50000);

  await host.emulateMedia({ reducedMotion: "reduce" });
  await signIn(host, person(event, "host"));
  await host.goto("/host");
  await host
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Earnings" })
    .click();
  await expect(host).toHaveURL(/\/host\/earnings$/);
  await expect(
    host.getByText("These are records only. TixWix does not move real money."),
  ).toBeVisible();
  // Before the evening is over there is nothing to pay.
  await expect(payable(host)).toContainText("BDT 0");
  await expect(button(host, "Request payout")).toBeDisabled();
  await expect(
    host.getByRole("region", { name: "Still waiting" }),
  ).toContainText("BDT 950");

  await endEvent(request, event.event_id);
  await host.reload();
  await expect(payable(host)).toContainText("BDT 950");
  await button(host, "Request payout").click();
  await expect(payable(host).getByRole("status")).toContainText(
    "You requested BDT 950.",
  );
  await expect(button(host, "Request payout")).toBeDisabled();
  await fits(host);
  const api = await apiAs(request, person(event, "host"));
  const read = async () => (await api.send("host/earnings")).body;
  const first = (await read()).payouts[0];
  expect(first).toMatchObject({
    state: "requested",
    sales_minor: 150000,
    refunds_minor: 50000,
    fee_percent: 5,
    fee_minor: 5000,
    amount_minor: 95000,
  });

  const admin = await another(browser, person(event, "admin"), {
    reducedMotion: "reduce",
  });
  await admin.goto("/admin/events");
  await admin
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Settlements" })
    .click();
  // Other tests ask for payouts at the same time.
  const card = (id: string) =>
    admin.getByRole("listitem").filter({
      has: admin.locator(`#reference-${id}`),
    });
  await expect(card(first.id)).toContainText("BDT 950");
  await card(first.id)
    .getByRole("button", { name: /^Reject/ })
    .click();
  await expect(card(first.id)).toContainText("Write a note");
  await card(first.id).getByLabel("Note for the host").fill("Wrong account.");
  await card(first.id)
    .getByRole("button", { name: /^Reject/ })
    .click();
  await expect(card(first.id)).toHaveCount(0);

  // The money is free again, for a new request. Two at once make one.
  await host.reload();
  await expect(payable(host)).toContainText("BDT 950");
  await expect(host.getByRole("table", { name: "Your payouts" })).toContainText(
    "Wrong account.",
  );
  const twice = await Promise.all([
    api.send("host/payouts", {}),
    api.send("host/payouts", {}),
  ]);
  expect(twice.map(({ status }) => status).sort()).toEqual([201, 409]);
  const next = twice.find(({ status }) => status === 201)!.body.payout;
  await admin.reload();
  await card(next.id).getByLabel("Payment reference").fill("Bank 118");
  await card(next.id)
    .getByRole("button", { name: /^Approve/ })
    .click();
  await expect(admin.getByText(/^The payout of BDT\s950/)).toContainText(
    "was approved.",
  );
  await host.reload();
  const payouts = host.getByRole("table", { name: "Your payouts" });
  await expect(payouts).toContainText("Reference: Bank 118");
  await expect(payable(host)).toContainText("BDT 0");
  expect((await read()).earnings.parts).toMatchObject({
    payable: none,
    requested: none,
    approved: { amount_minor: 95000 },
  });

  // It is decided, for every administrator and for good.
  const adminApi = await apiAs(request, person(event, "admin"));
  for (const id of [first.id, next.id])
    for (const decision of [
      { action: "approve", reference: "Again" },
      { action: "reject", note: "No." },
    ])
      expect(
        await adminApi.send(`admin/settlements/${id}`, decision),
      ).toMatchObject({
        status: 409,
        body: { error: "This payout has already been decided." },
      });
});

test("nobody else reads or takes a host's money", async ({ page, request }) => {
  const event = await seed(request);
  const [host, buyer, stranger] = await Promise.all(
    ["host", "customer", "other"].map((role) =>
      apiAs(request, person(event, role)),
    ),
  );
  await buy(buyer, event.slug, { seats: ["A1"] });
  await endEvent(request, event.event_id);
  const { payout } = (await host.send("host/payouts", {})).body;

  stranger.seen.length = 0;
  const decision = { action: "approve", reference: "Mine" };
  for (const who of [stranger, buyer]) {
    expect((await who.send("host/earnings")).status).toBe(403);
    expect((await who.send("host/payouts", {})).status).toBe(403);
  }
  for (const who of [stranger, buyer, host]) {
    for (const list of ["requested", "decided"])
      expect((await who.send(`admin/settlements?list=${list}`)).status).toBe(
        403,
      );
    expect(
      (await who.send(`admin/settlements/${payout.id}`, decision)).status,
    ).toBe(403);
  }
  for (const path of ["host/earnings", "admin/settlements"])
    expect((await request.get(`/api/${path}`)).status()).toBe(401);

  // Another host has earnings of their own, which are none.
  await approveHost(request, person(event, "other"), person(event, "admin"));
  const own = await stranger.send("host/earnings");
  expect(own.body).toMatchObject({
    earnings: { totals: none },
    payouts: [],
  });
  expect(await stranger.send("host/payouts", {})).toMatchObject({
    status: 409,
    body: { error: "There is nothing to pay out right now." },
  });
  for (const text of stranger.seen) expect(text).not.toContain(payout.id);

  // The page of a customer has no such place, and no way there.
  await signIn(page, person(event, "customer"));
  await expect(page.getByRole("link", { name: "Earnings" })).toHaveCount(0);
  for (const path of ["/host/earnings", "/admin/settlements"]) {
    await page.goto(path);
    await expect(page.getByText("Request payout")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /^(Earnings|Settlements)$/ }),
    ).toHaveCount(0);
  }
});
