import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { apiAs, buy, checkIn, deliverNotices } from "./api";
import { fakeSmtp } from "../support/fake-smtp.mjs";
import { another, onlyTheStandIn, person, seed, signIn } from "./support";
import { runWorker } from "./worker";

// Only for playwright.flow-older.config.ts, whose database does not have
// 20261224090000_ticket_transfers.sql. The site must work there as it did before.
test.beforeAll(({ request }) => onlyTheStandIn(request));

test("says that tickets cannot be sent, and everything else still works", async ({
  page,
  browser,
  request,
}) => {
  const event = await seed(request);
  const buyer = await apiAs(request, person(event, "customer"));
  const host = await apiAs(request, person(event, "host"));
  const { booking, session, tickets } = await buy(buyer, event.slug, {
    seats: ["A1", "A2"],
  });
  for (const ticket of tickets) expect(ticket).not.toHaveProperty("transfer");

  expect(await buyer.send("transfers?page=1")).toMatchObject({
    status: 200,
    body: { offers: [], tickets: [], page: 1, has_more: false },
  });
  const unknown = `transfers/${randomUUID()}`;
  expect((await buyer.send(unknown)).status).toBe(404);
  for (const reply of [
    await buyer.send(`tickets/${tickets[0].id}/transfer`, {
      email: "friend@example.test",
    }),
    await buyer.send(unknown, { action: "accept" }),
  ])
    expect(reply).toMatchObject({
      status: 503,
      body: { error: "Tickets cannot be sent on this site yet." },
    });
  const file = await buyer.send(`tickets/${tickets[0].id}/download`);
  expect(file.status).toBe(200);
  await deliverNotices(request);

  await signIn(page, person(event, "customer"));
  const title = tickets[0].event_title;
  await expect(
    page.getByRole("region", { name: "Your next event" }),
  ).toContainText(title);
  await expect(page.getByText("We couldn’t load this.")).toHaveCount(0);
  await page.goto("/dashboard/tickets");
  await expect(page.getByRole("region", { name: "Upcoming" })).toContainText(
    "2 tickets: Main A1 and Main A2",
  );
  await page.getByRole("link", { name: "View tickets" }).click();
  await expect(page).toHaveURL(new RegExp(`/checkout/${booking}/tickets$`));
  await expect(page.getByRole("img", { name: /^Admission QR/ })).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: /Main A1/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /Send/ })).toHaveCount(0);
  // The addresses of the feature lead nowhere, or to the booking.
  expect((await page.goto(`/${unknown}`))?.status()).toBe(404);
  await page.goto(`/tickets/${tickets[0].id}`);
  await expect(page).toHaveURL(new RegExp(`/checkout/${booking}/tickets$`));
  await page.goto("/dashboard/notifications");
  // The older inbox sends no title, so the site looks it up in the booking.
  await expect(page.getByText(title).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open booking" }).first(),
  ).toBeVisible();
  // Nor does this database know about emails, whatever the settings say.
  await expect(page.getByText(/email address/)).toHaveCount(0);
  const server = await fakeSmtp();
  const worker = await runWorker(
    "https://tickets.tixwix-check.org",
    server.port,
  );
  await server.close();
  expect(worker).toMatchObject({ status: 0 });
  expect(worker.output).toMatch(/deliver_notices \{[^}]*\}\s+Email is off/);
  expect(server.emails).toEqual([]);

  // Reports came later than this database.
  for (const path of ["host/reports", "host/reports/export"])
    expect(await host.send(path)).toMatchObject({
      status: 503,
      body: {
        error: "Reports are not ready on this site yet.",
        code: "REPORTS_UNAVAILABLE",
      },
    });
  const hosting = await another(browser, person(event, "host"));
  for (const query of ["", `?event=${event.event_id}`]) {
    await hosting.goto(`/host/reports${query}`);
    await expect(
      hosting.getByRole("heading", {
        name: "Reports are not ready on this site yet",
      }),
    ).toBeVisible();
  }
  await hosting.context().close();

  // And so did reviews.
  expect((await buyer.send(`events/${event.slug}/reviews`)).status).toBe(404);
  expect(await buyer.send("me/reviews")).toMatchObject({
    status: 200,
    body: { visits: [], has_more: false },
  });
  const admin = await apiAs(request, person(event, "admin"));
  expect(await admin.send("admin/reviews")).toMatchObject({
    status: 200,
    body: { cases: [], has_more: false },
  });
  for (const reply of [
    await buyer.send("me/reviews", { event_id: event.event_id, stars: 5 }),
    await buyer.send(`reviews/${randomUUID()}/report`, { reason: "spam" }),
    await admin.send(`admin/reviews/${randomUUID()}`, {
      version: 1,
      action: "keep",
    }),
  ])
    expect(reply).toMatchObject({
      status: 503,
      body: {
        error: "Reviews are not ready on this site yet.",
        code: "REVIEWS_UNAVAILABLE",
      },
    });
  await page.goto("/dashboard/reviews");
  await expect(
    page.getByRole("heading", {
      name: "Reviews are not ready on this site yet",
    }),
  ).toBeVisible();
  await page.goto("/dashboard/tickets");
  await expect(page.getByRole("region", { name: "Upcoming" })).toBeVisible();
  await expect(page.getByText("How was it?")).toHaveCount(0);
  expect((await page.goto(`/events/${event.slug}`))?.status()).toBe(200);
  await expect(page.getByText("Organized by")).toBeVisible();
  await expect(page.getByText(/out of 5/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Reviews" })).toHaveCount(0);
  const deciding = await another(browser, person(event, "admin"));
  await deciding.goto("/admin/reviews");
  await expect(
    deciding.getByRole("heading", {
      name: "Reviews are not ready on this site yet",
    }),
  ).toBeVisible();
  await deciding.goto("/admin/post-purchase");
  await expect(
    deciding.getByRole("heading", { name: "Notifications that were not" }),
  ).toBeVisible();
  await expect(deciding.getByText("Emails that were not sent")).toHaveCount(0);
  await deciding.context().close();

  // Private events and payouts came last. Nothing on the pages speaks of them.
  for (const reply of [
    await host.send("host/earnings"),
    await host.send("host/payouts", {}),
    await admin.send("admin/settlements"),
  ])
    expect(reply).toMatchObject({
      status: 503,
      body: { code: "PAYOUTS_UNAVAILABLE" },
    });
  expect(
    (await host.send(`host/events/${event.event_id}/guests`)).status,
  ).toBeGreaterThanOrEqual(400);
  const organizing = await another(browser, person(event, "host"));
  await organizing.goto(`/host/events/${event.event_id}`);
  await expect(organizing.getByLabel("Event title")).toBeVisible();
  await expect(organizing.getByText("Who can see it")).toHaveCount(0);
  for (const name of ["Guests", "Earnings"])
    await expect(
      organizing.getByRole("link", { name, exact: true }),
    ).toHaveCount(0);
  await organizing.goto(`/host/events/${event.event_id}/guests`);
  await expect(
    organizing.getByRole("heading", { name: "This is not here" }),
  ).toBeVisible();
  // Nor of lists of showtimes and tickets, halls, sale dates and limits.
  const noLists = async () => {
    for (const name of [/^Add a (showtime|ticket type)$/, /^Remove /])
      await expect(organizing.getByRole("button", { name })).toHaveCount(0);
    for (const label of [/^Hall/, /^Sale (starts|ends)/, /per customer$/])
      await expect(organizing.getByLabel(label)).toHaveCount(0);
    for (const label of ["Starts at (Asia/Dhaka)", "Ticket category"])
      await expect(organizing.getByLabel(label)).toHaveCount(1);
  };
  await organizing.goto(`/host/events/${event.event_id}`);
  await expect(
    organizing.getByText("This event has 2 sessions."),
  ).toBeVisible();
  await noLists();
  await organizing.goto("/host/events/new");
  await noLists();
  await organizing.getByLabel("Event title").fill("Still possible");
  await organizing
    .getByRole("button", { name: "Save draft", exact: true })
    .click();
  await expect(organizing).toHaveURL(/\/host\/events\/[0-9a-f-]+$/);
  await organizing.goto("/host/earnings");
  await expect(
    organizing.getByRole("heading", {
      name: "Payouts are not ready on this site yet",
    }),
  ).toBeVisible();

  // Nor of the assistant, although this site has a key for one.
  await organizing.goto(`/host/events/${event.event_id}`);
  await expect(
    organizing.getByRole("link", { name: "Promo campaigns" }),
  ).toBeVisible();
  await expect(
    organizing.getByRole("link", { name: "Questions and rules" }),
  ).toHaveCount(0);
  await organizing.context().close();
  for (const path of [
    `/events/${event.slug}`,
    `/checkout/${booking}/tickets`,
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chat with the assistant" })).toHaveCount(0);
  }
  expect(
    await buyer.send(`events/${event.slug}/assistant`, { question: "Where?" }),
  ).toMatchObject({ status: 503, body: { code: "ASSISTANT_UNAVAILABLE" } });
  // And of complaints and points.
  for (const [who, path, data] of [
    [
      buyer,
      `reservations/${booking}/complaints`,
      { topic: "event", body: "x" },
    ],
    [buyer, `complaints/${randomUUID()}`, { action: "solve" }],
    [buyer, `reservations/${booking}/points`, { points: 1 }],
    [host, `host/complaints/${randomUUID()}`, { body: "x" }],
    [
      admin,
      `admin/complaints/${randomUUID()}`,
      { outcome: "accepted", note: "x" },
    ],
  ] as const)
    expect(await who.send(path, data), path).toMatchObject({
      status: 503,
      body: { code: "AFTERCARE_UNAVAILABLE" },
    });
  await page.goto(`/checkout/${booking}/tickets`);
  await expect(page.getByRole("img", { name: /^Admission QR/ })).toHaveCount(2);
  await expect(page.getByText("A problem with this booking")).toHaveCount(0);
  await page.goto(`/checkout/${booking}`);
  await expect(page.getByText(/points/i)).toHaveCount(0);
  await page.goto("/dashboard/points");
  await expect(
    page.getByRole("heading", {
      name: "Points are not ready on this site yet",
    }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "My points" })).toHaveCount(0);

  const operations = await host.send(
    `host/events/${event.event_id}/operations`,
  );
  expect(operations.status).toBe(200);
  expect(operations.body.operations.sessions[0]).not.toHaveProperty(
    "passed_on",
  );
  expect(
    await checkIn(host, event.event_id, session, tickets[0].code),
  ).toMatchObject({ status: "accepted" });
  expect(await checkIn(host, event.event_id, session, "0".repeat(32))).toEqual({
    status: "invalid",
  });
});
