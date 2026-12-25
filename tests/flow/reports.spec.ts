import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { count, taka, type HostReport } from "../../src/lib/reports";
import { readCsv, sumOf } from "../support/csv";
import {
  addPromo,
  apiAs,
  approveHost,
  buy,
  checkIn,
  refund,
  type Person,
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

// What a host reads about real sales, refunds and visits: the site itself on the
// real migrations, on an embedded database. Nothing here is Supabase.
test.beforeAll(({ request }) => onlyTheStandIn(request));

/** Three seats and two people standing, ten percent off. One seat is paid back,
    another refund is open, and two people come. */
export async function busyEvent(
  request: Parameters<typeof seed>[0],
  event: Awaited<ReturnType<typeof seed>>,
) {
  const [host, buyer] = await Promise.all(
    ["host", "customer"].map((role) => apiAs(request, person(event, role))),
  );
  await addPromo(host, event.event_id, "OPENING10", 10);
  const bought = await buy(buyer, event.slug, {
    seats: ["A1", "A2", "A3"],
    tickets: 2,
    promo: "OPENING10",
  });
  const seat = (name: string) =>
    bought.tickets.find(({ label }) => label === `Main ${name}`)!;
  const back = await refund(buyer, bought.booking, seat("A1").id);
  const open = await refund(buyer, bought.booking, seat("A2").id, "open");
  const standing = bought.tickets.find((ticket) => !ticket.is_numbered)!;
  for (const { code } of [seat("A3"), standing])
    expect(
      await checkIn(host, event.event_id, bought.session, code),
    ).toMatchObject({ status: "accepted" });
  return { host, buyer, bought, back, open };
}
const readReport = async (host: Person, query = ""): Promise<HostReport> => {
  const { status, text, body } = await host.send(`host/reports${query}`);
  expect(status, text).toBe(200);
  return body.report;
};

test("a report and its file agree about what was sold, paid back and used", async ({
  request,
}) => {
  const event = await seed(request);
  const { host, buyer, bought, back, open } = await busyEvent(request, event);
  // Three seats at 500 and two tickets at 250 are 2000. Ten percent is 200.
  const query = `?event=${event.event_id}`;
  const report = await readReport(host, query);
  expect(report.totals).toEqual({
    sold: 5,
    gross_minor: 200000,
    discount_minor: 20000,
    paid_minor: 180000,
    refunded: 1,
    refunded_minor: back,
    net_minor: 180000 - back,
    attended: 2,
  });
  expect(back).toBe(45000);
  expect(report.open_refunds).toEqual({ tickets: 1, amount_minor: open });
  expect(report.sessions).toHaveLength(2);
  expect(report.sessions!.find(({ id }) => id === bought.session)!.now).toEqual(
    {
      capacity: 29,
      sold: 4,
      held: 0,
      remaining: 25,
      refund_pending: 1,
      attended: 2,
    },
  );

  const file = await host.send(`host/reports/export${query}`);
  expect(file.status).toBe(200);
  expect(file.headers["content-type"]).toBe("text/csv; charset=utf-8");
  expect(file.headers["cache-control"]).toBe("private, no-store");
  expect(file.headers["content-disposition"]).toBe(
    `attachment; filename="tixwix-${report.from}-to-${report.to}.csv"`,
  );
  const rows = readCsv(file.text);
  const { totals } = report;
  const count = (what: string) =>
    rows.filter((row) => row.What === what).length;
  expect([count("Sale"), count("Refund"), count("Check-in")]).toEqual([
    totals.sold,
    totals.refunded,
    totals.attended,
  ]);
  expect(sumOf(rows, "Ticket price (BDT)")).toBe(totals.gross_minor);
  expect(sumOf(rows, "Discount (BDT)")).toBe(totals.discount_minor);
  expect(sumOf(rows, "Amount (BDT)")).toBe(totals.net_minor);

  // Nobody else gets it, and an unknown event looks like somebody else's.
  const admin = await apiAs(request, person(event, "admin"));
  await approveHost(request, person(event, "other"), person(event, "admin"));
  const rival = await apiAs(request, person(event, "other"));
  for (const path of ["host/reports", "host/reports/export"]) {
    expect((await rival.send(`${path}${query}`)).status).toBe(404);
    expect((await rival.send(path)).status).toBe(200);
    for (const somebody of [buyer, admin])
      expect((await somebody.send(`${path}${query}`)).status).toBe(403);
    expect((await host.send(`${path}?event=${randomUUID()}`)).status).toBe(404);
    expect((await host.send(`${path}?from=2026-12-01`)).status).toBe(422);
  }
  for (const secret of [buyer.email, bought.booking, bought.tickets[0].id])
    for (const text of [file.text, JSON.stringify(report)])
      expect(text).not.toContain(secret);
});

/** The four large figures as they stand on the page. */
const figure = (page: Page, name: string) =>
  page
    .locator("section[aria-labelledby=numbers] dl > div")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("dd")
    .first();
async function showsReport(page: Page, { totals }: HostReport) {
  for (const [name, value] of [
    ["Tickets sold", count(totals.sold)],
    ["Net sales", taka(totals.net_minor)],
    ["Refunded", taka(totals.refunded_minor)],
    ["Came in", count(totals.attended)],
  ])
    await expect(figure(page, name)).toHaveText(value);
}

test("a host reads the report with the keyboard, and its file adds up to the page", async ({
  page,
  request,
}) => {
  const event = await seed(request);
  const { host, bought, open } = await busyEvent(request, event);
  const report = await readReport(host, `?event=${event.event_id}`);
  await signIn(page, person(event, "host"));

  // From the event to its report.
  await page.goto(`/host/events/${event.event_id}`);
  const pages = page.getByRole("navigation", { name: "Pages of this event" });
  await pages.getByRole("link", { name: "Report", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(
    new RegExp(`/host/reports\\?event=${event.event_id}$`),
  );
  await showsReport(page, report);
  await expect(
    page.getByRole("navigation", { name: "Workspace" }).getByRole("link", {
      name: "Reports",
    }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByText(`Right now, 1 ticket waits for a refund. ${taka(open)}`),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Right now" }).getByRole("listitem"),
  ).toHaveCount(2);

  const saved = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV" }).focus();
  await page.keyboard.press("Enter");
  const file = await saved;
  expect(file.suggestedFilename()).toBe(
    `tixwix-${report.from}-to-${report.to}.csv`,
  );
  const rows = readCsv(await readFile(await file.path(), "utf8"));
  await expect(figure(page, "Net sales")).toHaveText(
    taka(sumOf(rows, "Amount (BDT)")),
  );

  // One session, by keyboard. The page stays where it is and so does the focus.
  await page
    .getByLabel("Session (Asia/Dhaka)")
    .selectOption({ value: bought.session });
  await button(page, "Show report").focus();
  const before = await page.evaluate(() => window.scrollY);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`&session=${bought.session}&from=`));
  await expect(
    page.getByRole("region", { name: "Right now" }).getByRole("listitem"),
  ).toHaveCount(1);
  await showsReport(page, report);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await expect(button(page, "Show report")).toBeFocused();

  // A period without anything.
  await page.goto("/host/reports?from=2026-01-01&to=2026-01-31");
  await expect(
    page.getByRole("heading", { name: "Nothing in this period" }),
  ).toBeVisible();
  // An address that somebody shortened.
  await page.goto(`/host/reports?event=${event.event_id}&from=2026-01-01`);
  await expect(
    page.getByText("The dates in this address do not work"),
  ).toBeVisible();
  await showsReport(page, report);
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test("a host changes the period by touch", async ({ page, request }) => {
    const event = await seed(request);
    const { host } = await busyEvent(request, event);
    const report = await readReport(host);
    await signIn(page, person(event, "host"));
    await page.goto("/host");
    await page
      .getByRole("navigation", { name: "Hosting" })
      .getByRole("link", { name: "Reports" })
      .tap();
    await showsReport(page, report);
    await fits(page);
    await page.getByRole("link", { name: "Last 365 days" }).tap();
    await expect(
      page.getByRole("heading", { name: "Month by month" }),
    ).toBeVisible();
    await showsReport(page, report);
    await page.getByRole("radio", { name: "Tickets sold" }).tap();
    await expect(
      page.getByRole("img", { name: /^Tickets sold for each month/ }),
    ).toBeVisible();
    await fits(page);
    // The table leads to the event, with the same period.
    const title = (await readReport(host)).events![0].title;
    await page
      .getByRole("table", { name: "By event" })
      .getByRole("link", { name: title })
      .tap();
    await expect(page).toHaveURL(
      new RegExp(`reports\\?event=${event.event_id}&from=`),
    );
    await expect(
      page.getByRole("heading", { name: "By ticket type" }),
    ).toBeVisible();
  });
});

test("the page needs no JavaScript, and tells nobody else anything", async ({
  page,
  browser,
  request,
}) => {
  const event = await seed(request);
  const { host, bought } = await busyEvent(request, event);
  const report = await readReport(host);
  await signIn(page, person(event, "host"));
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const plain = await context.newPage();
  await plain.goto("/host/reports");
  await showsReport(plain, report);
  // It is there to see, and not only in the page while a placeholder stands.
  await expect(figure(plain, "Net sales")).toBeVisible();
  await plain.getByLabel("Event", { exact: true }).selectOption(event.event_id);
  await button(plain, "Show report").click();
  await expect(plain.getByLabel("Session (Asia/Dhaka)")).toBeVisible();
  await showsReport(plain, report);
  // A session of some other event means the whole event.
  await plain.goto(
    `/host/reports?event=${event.event_id}&session=${randomUUID()}`,
  );
  await showsReport(plain, report);
  await context.close();

  const address = `/host/reports?event=${event.event_id}&session=${bought.session}`;
  for (const role of ["customer", "admin"]) {
    const somebody = await another(browser, person(event, role));
    await somebody.goto(address);
    await expect(
      somebody.getByRole("heading", { name: "Reports", exact: true }),
    ).toHaveCount(0);
    await expect(
      somebody.getByRole("link", { name: "Reports", exact: true }),
    ).toHaveCount(0);
    await somebody.context().close();
  }
  // A bookmark leads to the sign-in page and back.
  const stranger = await browser.newPage();
  await stranger.goto(address);
  await expect(stranger).toHaveURL(
    `/login?next=${encodeURIComponent(address)}`,
  );
  await stranger.close();
  // Another host gets what the host gets for an event that is not there.
  await approveHost(request, person(event, "other"), person(event, "admin"));
  const rival = await another(browser, person(event, "other"));
  const nothing = (one: Page) =>
    one.getByRole("heading", { name: "This is not here", exact: true });
  expect((await rival.goto(address))?.status()).toBe(404);
  await expect(nothing(rival)).toBeVisible();
  await rival.goto("/host/reports");
  await expect(
    rival.getByRole("heading", { name: "You have no published event yet" }),
  ).toBeVisible();
  await rival.context().close();
  for (const unknown of [randomUUID(), "somewhere"]) {
    const answer = await page.goto(`/host/reports?event=${unknown}`);
    expect(answer?.status()).toBe(404);
    await expect(nothing(page)).toBeVisible();
  }
});
