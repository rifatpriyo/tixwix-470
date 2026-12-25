import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { EventDetail } from "../../src/lib/events";
import { apiAs, buy, type Person } from "./api";
import {
  another,
  button,
  fits,
  onlyTheStandIn,
  person,
  seed,
  signIn,
  type Seed,
} from "./support";

// A private event from its first draft to the last ticket of a guest, and what
// somebody without an invitation gets out of it, which is nothing.
test.beforeAll(({ request }) => onlyTheStandIn(request));
test.beforeEach(() => test.slow());

/** Approves an event that waits, through the site. */
async function approve(request: APIRequestContext, people: Seed, id: string) {
  const admin = await apiAs(request, person(people, "admin"));
  const { body } = await admin.send(`admin/events/${id}`);
  const done = await admin.send(`admin/events/${id}/review`, {
    version: body.event.version,
    action: "publish",
  });
  expect(done.status, done.text).toBe(200);
}
/** What selling a place on the event answers to this person. */
const ask = (who: Person, event: EventDetail, quantity = 1) =>
  who.send("reservations", {
    session_id: event.sessions[0].id,
    idempotency_key: randomUUID(),
    seat_ids: [],
    general_admission: [{ category_id: event.tickets[0].id, quantity }],
  });

test("only a guest who accepts can see a private event and buy, up to the limit", async ({
  page: host,
  browser,
  request,
}) => {
  const people = await seed(request);
  const title = `House Party ${people.event_id.slice(0, 8)}`;
  await host.emulateMedia({ reducedMotion: "reduce" });
  await signIn(host, person(people, "host"));
  await host.goto("/host/events/new");
  const field = (label: string) => host.getByLabel(label, { exact: true });
  await expect(host.getByRole("radio", { name: /^Public/ })).toBeChecked();
  await field("Event title").fill(title);
  await host.getByRole("radio", { name: /^Private/ }).check();
  await field("Description").fill("Songs for friends, on a roof.");
  await field("Category").selectOption("concert");
  await field("Starts at (Asia/Dhaka)").fill("2099-03-01T19:00");
  await field("Ends at (Asia/Dhaka)").fill("2099-03-01T22:00");
  await field("Venue name").fill("Rooftop 9");
  await field("City").fill("Dhaka");
  await field("Venue address").fill("Road 9, Banani");
  await field("Ticket category").fill("Cushion");
  await field("Ticket price (BDT)").fill("200");
  await field("Capacity").fill("6");
  await button(host, "Save draft").click();
  await expect(host).toHaveURL(/\/host\/events\/[0-9a-f-]+$/);
  await expect(host.getByRole("status")).toContainText("Draft saved");
  const id = host.url().split("/").pop()!;
  await field("Poster image").setInputFiles({
    name: "poster.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 400, height: 500, channels: 3, background: "#7a3b12" },
    })
      .png()
      .toBuffer(),
  });
  await button(host, "Save draft").click();
  await expect(host.getByRole("status")).toContainText("Draft saved");
  await button(host, "Submit for review").click();
  await expect(host.getByRole("status")).toContainText("Submitted");
  await approve(request, people, id);

  // The host invites two people, and has two places left.
  await host.goto(`/host/events/${id}`);
  await host.getByRole("link", { name: "Guests", exact: true }).click();
  await expect(host.getByText("0 of 6 places promised")).toBeVisible();
  const invite = async (email: string, limit: number) => {
    await field("Email address").fill(email);
    await field("Ticket limit").fill(String(limit));
    await field("Reply by (Asia/Dhaka)").fill("2099-02-01T18:00");
    await button(host, "Invite guest").click();
  };
  const [guest, second, stranger] = [
    person(people, "customer"),
    person(people, "customer_b"),
    person(people, "other"),
  ];
  const news = host
    .getByRole("region", { name: "Invite a guest" })
    .getByRole("status");
  await invite(guest.email.toUpperCase(), 3);
  await expect(news).toContainText(/^Invited /);
  await invite(second.email, 4);
  await expect(news).toContainText("3 left to give away");
  await invite(second.email, 3);
  await expect(news).toContainText(/^Invited /);
  await expect(host.getByText("6 of 6 places promised")).toBeVisible();

  const ownApi = await apiAs(request, person(people, "host"));
  const { event }: { event: EventDetail } = (
    await ownApi.send(`host/events/${id}`)
  ).body;
  const path = `/events/${event.slug}`;

  // Without an account there is only a way to sign in, which leads back here.
  const visitor = await (
    await browser.newContext({ reducedMotion: "reduce" })
  ).newPage();
  expect((await visitor.goto(path))?.status()).toBe(404);
  await expect(
    visitor.getByRole("heading", { name: "Event unavailable" }),
  ).toBeVisible();
  await expect(visitor.getByText(title)).toHaveCount(0);
  await visitor
    .getByRole("main")
    .getByRole("link", { name: "Sign in" })
    .click();
  await visitor.getByLabel("Email address").fill(guest.email);
  await visitor.getByLabel("Password", { exact: true }).fill(guest.password);
  await button(visitor, "Sign in").click();
  await expect(visitor).toHaveURL(new RegExp(`${path}$`));
  await expect(
    visitor.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const poster = visitor.getByRole("img", { name: `${title} poster` });
  await expect
    .poll(() => poster.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  // Not before an answer.
  const guestApi = await apiAs(request, guest);
  expect(await ask(guestApi, event)).toMatchObject({
    status: 409,
    body: {
      error:
        "This event is private. Only guests who accepted an invitation can buy tickets.",
    },
  });
  await button(visitor, "Accept invitation").click();
  await expect(
    visitor.getByRole("heading", { name: "You accepted the invitation" }),
  ).toBeFocused();
  await visitor.getByLabel("Cushion quantity").fill("2");
  await button(visitor, "Continue to checkout").click();
  await expect(visitor).toHaveURL(/\/checkout\/[0-9a-f-]+$/);
  await visitor
    .getByRole("checkbox", { name: /I accept the refund policy/ })
    .check();
  await button(visitor, "Start demo payment").click();
  await button(visitor, "Simulate success").click();
  await expect(visitor.getByText("Demo payment confirmed")).toBeVisible();

  // One is left. Two more are too many, on the page as well.
  await visitor.goto(path);
  await expect(
    visitor.getByText(/You have 2 already, so 1 is left/),
  ).toBeVisible();
  await visitor.getByLabel("Cushion quantity").fill("2");
  await button(visitor, "Continue to checkout").click();
  await expect(
    visitor.getByText(
      "This is over your limit. Your invitation is for 3 tickets and you have 2 already.",
    ),
  ).toBeVisible();
  await fits(visitor);

  // The other guest says no, and the places go back to the host.
  const no = await another(browser, second, { reducedMotion: "reduce" });
  await no.goto(path);
  await button(no, "Decline").click();
  await expect(
    no.getByRole("heading", { name: "You declined the invitation" }),
  ).toBeFocused();
  expect((await no.goto(path))?.status()).toBe(404);
  await host.reload();
  await expect(host.getByText("3 of 6 places promised")).toBeVisible();
  const list = host.getByRole("table", { name: "Guests" });
  const row = (email: string) =>
    list.getByRole("row").filter({ hasText: email });
  await expect(row(guest.email)).toContainText("Accepted");
  await expect(row(guest.email)).toContainText("2 of 3");
  await expect(row(guest.email).getByRole("button")).toHaveCount(0);
  await expect(row(second.email)).toContainText("Declined");

  // Bookings settle whether it is private.
  await host.goto(`/host/events/${id}`);
  await host.getByRole("radio", { name: /^Public/ }).check();
  await button(host, "Save draft").click();
  await expect(
    host.getByText(/cannot change between public and private/),
  ).toBeVisible();

  // Somebody who was not invited has the link, and it is worth nothing.
  const outside = await another(browser, stranger, { reducedMotion: "reduce" });
  expect((await outside.goto(path))?.status()).toBe(404);
  await expect(
    outside.getByRole("heading", { name: "Event unavailable" }),
  ).toBeVisible();
  await expect(outside.getByRole("main")).toContainText(stranger.email);
  await expect(button(outside, "Use another account")).toBeVisible();
  const outsider = await apiAs(request, stranger);
  for (const from of [
    "/",
    "/events",
    `/events?q=${encodeURIComponent(title)}`,
  ]) {
    await outside.goto(from);
    await expect(outside.getByRole("heading", { level: 1 })).toBeVisible();
    // The search repeats its own words, so look for the event itself.
    await expect(outside.locator(`a[href*="${event.slug}"]`)).toHaveCount(0);
    await expect(outside.getByRole("heading", { name: title })).toHaveCount(0);
  }
  for (const who of [outsider, guestApi, ownApi]) {
    const { body } = await who.send(`events?q=${encodeURIComponent(title)}`);
    expect(body).toMatchObject({ events: [], total: 0 });
  }
  for (const [address, data] of [
    [`events/${event.slug}`, undefined],
    [`events/${event.slug}/calendar`, undefined],
    [`events/${event.slug}/reviews`, undefined],
    [`sessions/${event.sessions[0].id}/availability`, undefined],
    [`event-posters/${id}`, undefined],
  ] as const) {
    expect((await outsider.send(address, data)).status, address).toBe(404);
    expect((await request.get(`/api/${address}`)).status(), address).toBe(404);
    const allowed = await guestApi.send(address);
    expect(allowed.status, address).toBe(200);
    expect(allowed.headers["cache-control"], address).toContain("no-store");
  }
  expect((await ask(outsider, event)).status).toBe(409);
  // Nor does the waitlist lead in, for anybody.
  for (const who of [outsider, guestApi]) {
    const waiting = await who.send("waitlist", {
      action: "join",
      session_id: event.sessions[0].id,
      category_id: event.tickets[0].id,
      quantity: 1,
    });
    expect(waiting.status, waiting.text).toBeGreaterThanOrEqual(400);
  }
  for (const text of outsider.seen)
    for (const secret of [title, guest.email, "Rooftop 9"])
      expect(text).not.toContain(secret);
  expect((await outsider.send("reservations?page=1")).text).not.toContain(
    title,
  );
});

test("a hold counts, a withdrawn guest is out, and a second tab buys nothing extra", async ({
  request,
}) => {
  const people = await seed(request);
  const [host, guest, second] = await Promise.all(
    ["host", "customer", "customer_b"].map((role) =>
      apiAs(request, person(people, role)),
    ),
  );
  const saved = await host.send("host/events", {
    version: null,
    poster: null,
    data: {
      title: `Listening Room ${people.event_id.slice(0, 8)}`,
      description: "New songs, before anybody else.",
      category: "concert",
      venue_name: "Studio 4",
      address: "Mirpur Road",
      city: "Dhaka",
      starts_at: "2099-03-01T19:00",
      ends_at: "2099-03-01T22:00",
      ticket_name: "Chair",
      price: 100,
      capacity: 10,
      visibility: "private",
    },
  });
  expect(saved.status, saved.text).toBe(201);
  const { id, version, slug } = saved.body.event;
  await host.send(`host/events/${id}/submit`, { version, action: "submit" });
  await approve(request, people, id);
  const invite = async (email: string) => {
    const made = await host.send(`host/events/${id}/guests`, {
      email,
      ticket_limit: 2,
      reply_by: "2099-02-01T18:00:00+06:00",
    });
    expect(made.status, made.text).toBe(201);
    return made.body.invitation.id as string;
  };
  const [mine, other] = [await invite(guest.email), await invite(second.email)];
  for (const [who, one] of [
    [guest, mine],
    [second, other],
  ] as const)
    expect(
      (await who.send(`invitations/${one}`, { action: "accept" })).status,
    ).toBe(200);
  // Nobody answers for somebody else.
  expect(
    (await guest.send(`invitations/${other}`, { action: "decline" })).status,
  ).toBe(404);

  const { event } = (await guest.send(`events/${slug}`)).body;
  const tabs = await Promise.all([ask(guest, event, 2), ask(guest, event, 2)]);
  expect(tabs.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(tabs.find(({ status }) => status === 409)!.body.error).toMatch(
    /^This is over your limit/,
  );
  // The hold keeps the first guest on the list. The second can go.
  const withdraw = (one: string) =>
    host.send(`host/invitations/${one}`, { action: "withdraw" });
  expect((await withdraw(mine)).status).toBe(409);
  expect((await withdraw(other)).status).toBe(200);
  expect((await second.send(`events/${slug}`)).status).toBe(404);
  expect((await ask(second, event)).status).toBe(409);
  // A public event is as it was, without any invitation.
  await buy(second, people.slug, { tickets: 1 });
});
