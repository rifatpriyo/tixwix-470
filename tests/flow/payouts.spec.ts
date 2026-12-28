import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  apiAs,
  approveHost,
  buy,
  endEvent,
  refund,
  requestPayout,
} from "./api";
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
  page.getByRole("region", { name: "Available to pay out" });

test("a host adds an account and requests a payout, and an administrator pays it", async ({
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
    host.getByText("Test mode: no money is transferred."),
  ).toBeVisible();
  // Before the evening is over there is nothing to pay.
  await expect(payable(host)).toContainText("BDT 0");
  await expect(button(host, "Request payout")).toBeDisabled();
  await expect(
    host.getByRole("table", { name: "Where the money is" }).getByRole("row", {
      name: /^Waiting/,
    }),
  ).toContainText("950.00");

  await endEvent(request, event.event_id);
  await host.reload();
  await expect(payable(host)).toContainText("BDT 950");
  await host.waitForLoadState("networkidle");
  // It goes nowhere without an account.
  await button(host, "Request payout").click();
  await expect(payable(host).getByRole("status")).toHaveText(
    "Add a payout account below first.",
  );
  await host.getByLabel("Name of the account holder").fill("Main Hall");
  await host.getByLabel("Name of the bank").fill("City Bank");
  await host.getByLabel("Last 4 digits of the account number").fill("4821");
  await button(host, "Save account").click();
  await expect(button(host, "Change account")).toBeVisible();
  await button(host, "Request payout").click();
  await expect(payable(host)).toContainText("City Bank, ending 4821");
  await button(host, "Confirm request").click();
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
    account: { provider: "City Bank", last4: "4821" },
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
      has: admin.locator(`#note-${id}`),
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
    api.send("host/payouts", { amount_minor: 95000 }),
    api.send("host/payouts", { amount_minor: 95000 }),
  ]);
  expect(twice.map(({ status }) => status).sort()).toEqual([201, 409]);
  const next = twice.find(({ status }) => status === 201)!.body.payout;
  await admin.reload();
  await admin.waitForLoadState("networkidle");
  await card(next.id)
    .getByRole("button", { name: /^Approve and pay/ })
    .click();
  await expect(card(next.id)).toContainText("City Bank, ending 4821");
  await card(next.id).getByRole("button", { name: "Confirm payment" }).click();
  await expect(admin.getByText(/^The payout of BDT\s950/)).toContainText(
    "was paid.",
  );
  await host.reload();
  const payouts = host.getByRole("table", { name: "Your payouts" });
  await expect(payouts).toContainText(/Reference: TWP-\d{8}-[0-9A-Z]{6}/);
  await expect(payable(host)).toContainText("BDT 0");
  expect((await read()).earnings.parts).toMatchObject({
    payable: none,
    requested: none,
    approved: { amount_minor: 95000 },
  });

  // Its page says how it went and what it is made of, and so does the file.
  await payouts.getByRole("link", { name: /^PO-/ }).first().click();
  await expect(host).toHaveURL(new RegExp(`/host/earnings/${next.id}$`));
  await expect(host.getByRole("list", { name: "Payout steps" })).toContainText(
    "Paid",
  );
  const statement = host.getByRole("table", { name: "Statement" });
  await expect(
    statement.getByRole("row", { name: /^All sessions/ }),
  ).toContainText(/4\s*1,500\.00\s*500\.00/);
  await fits(host);
  const download = host.waitForEvent("download");
  await host.getByRole("link", { name: "Download CSV" }).click();
  const file = await readFile(await (await download).path(), "utf8");
  // Two seats and two tickets less one refund, and the fee: 950 in the last column.
  const amounts = file.match(/-?\d+\.\d\d(?=\r\n)/g)!.map(Number);
  expect(amounts.reduce((sum, value) => sum + value, 0)).toBe(950);
  expect(file).toContain("Test mode: no money is transferred.");
  for (const page of [await host.content(), file])
    expect(page).not.toContain(buyer.email);

  // It is decided, for every administrator and for good.
  const adminApi = await apiAs(request, person(event, "admin"));
  for (const id of [first.id, next.id])
    for (const decision of [
      { action: "approve" },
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
  const { payout } = (await requestPayout(host)).body;

  stranger.seen.length = 0;
  const decision = { action: "approve" };
  for (const who of [stranger, buyer]) {
    expect((await who.send("host/earnings")).status).toBe(403);
    expect((await who.send("host/payouts", {})).status).toBe(403);
    expect(
      (
        await who.send("host/payout-account", {
          kind: "bank",
          holder: "Mine",
          provider: "Mine",
          last4: "0000",
        })
      ).status,
    ).toBe(403);
    expect((await who.send(`payouts/${payout.id}/statement`)).status).toBe(403);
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
  for (const path of [
    "host/earnings",
    "admin/settlements",
    `payouts/${payout.id}/statement`,
  ])
    expect((await request.get(`/api/${path}`)).status()).toBe(401);

  // Another host has earnings of their own, which are none.
  await approveHost(request, person(event, "other"), person(event, "admin"));
  const own = await stranger.send("host/earnings");
  expect(own.body).toMatchObject({
    earnings: { totals: none },
    payouts: [],
  });
  expect((await stranger.send(`payouts/${payout.id}/statement`)).status).toBe(
    404,
  );
  expect((await requestPayout(stranger)).status).toBe(422);
  expect(await stranger.send("host/payouts", {})).toMatchObject({
    status: 409,
    body: { error: "There is nothing to pay out right now." },
  });
  for (const text of stranger.seen) expect(text).not.toContain(payout.id);

  // The page of a customer has no such place, and no way there.
  await signIn(page, person(event, "customer"));
  await expect(page.getByRole("link", { name: "Earnings" })).toHaveCount(0);
  for (const path of [
    "/host/earnings",
    `/host/earnings/${payout.id}`,
    "/admin/settlements",
    `/admin/settlements/${payout.id}`,
  ]) {
    await page.goto(path);
    await expect(page.getByText("Request payout")).toHaveCount(0);
    await expect(page.getByText("City Bank")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /^(Earnings|Settlements)$/ }),
    ).toHaveCount(0);
  }
});
