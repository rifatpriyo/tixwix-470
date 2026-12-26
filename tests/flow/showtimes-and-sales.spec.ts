import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { EventDetail } from "../../src/lib/events";
import { apiAs } from "./api";
import {
  another,
  button,
  onlyTheStandIn,
  person,
  ready,
  seed,
  signIn,
  type Seed,
} from "./support";

// Two features of docs/showtimes-and-sales-rules.md, from the host's form to the
// customer's page.
test.beforeAll(({ request }) => onlyTheStandIn(request));
test.beforeEach(() => test.slow());

const status = (page: Page) => page.getByRole("status");
/** A new event with everything but its times and tickets. */
async function start(host: Page, people: Seed, title: string, venue: string) {
  await host.emulateMedia({ reducedMotion: "reduce" });
  await signIn(host, person(people, "host"));
  await host.goto("/host/events/new");
  const field = (label: string) => host.getByLabel(label, { exact: true });
  await field("Event title").fill(title);
  await field("Description").fill("Songs in a courtyard.");
  await field("Category").selectOption("concert");
  await field("Venue name").fill(venue);
  await field("City").fill("Dhaka");
  await field("Venue address").fill("Lake Road");
  const row = (name: string) => host.getByRole("group", { name, exact: true });
  const times = async (n: number, from: string, to: string) => {
    await row(`Showtime ${n}`).getByLabel("Starts at (Asia/Dhaka)").fill(from);
    await row(`Showtime ${n}`).getByLabel("Ends at (Asia/Dhaka)").fill(to);
  };
  const ticket = async (n: number, name: string, price: string) => {
    await row(`Ticket type ${n}`).getByLabel("Ticket category").fill(name);
    await row(`Ticket type ${n}`).getByLabel("Ticket price (BDT)").fill(price);
    await row(`Ticket type ${n}`).getByLabel("Capacity").fill("20");
  };
  return { field, row, times, ticket };
}
async function save(host: Page) {
  await button(host, "Save draft").click();
  await expect(status(host)).toContainText("Draft saved");
  await expect(host).toHaveURL(/\/host\/events\/[0-9a-f-]+$/);
  return host.url().split("/").pop()!;
}
async function submit(host: Page) {
  await button(host, "Submit for review").click();
  await expect(status(host)).toContainText("Submitted");
}
async function approve(request: APIRequestContext, people: Seed, id: string) {
  const admin = await apiAs(request, person(people, "admin"));
  const { event } = (await admin.send(`admin/events/${id}`)).body;
  return admin.send(`admin/events/${id}/review`, {
    version: event.version,
    action: "publish",
  });
}

test("an event with two showtimes, in a hall that is free for both", async ({
  page: host,
  browser,
  request,
}) => {
  const people = await seed(request);
  const run = people.event_id.slice(0, 8);
  const title = `Two Evenings ${run}`;
  const venue = `Star House ${run}`;
  const form = await start(host, people, title, venue);
  await form.field("Hall (optional)").fill("Hall 2");
  await form.ticket(1, "Entry", "300");
  await form.times(1, "2099-05-01T18:00", "2099-05-01T20:00");
  await button(host, "Add a showtime").click();
  await form.times(2, "2099-05-01T19:00", "2099-05-01T21:00");
  const id = await save(host);

  // They overlap, and the host reads which.
  await button(host, "Submit for review").click();
  await expect(status(host)).toContainText(
    "Overlapping another showtime of this event: 1 May 2099, 18:00; 1 May 2099, 19:00.",
  );
  // One may start when the other ends.
  await form.times(2, "2099-05-01T20:00", "2099-05-01T22:00");
  await save(host);
  await submit(host);
  expect((await approve(request, people, id)).status).toBe(200);

  // Another event cannot have that hall then, and the site does not say whose
  // it is. The hall next door is free.
  const ownApi = await apiAs(request, person(people, "host"));
  const { event }: { event: EventDetail } = (
    await ownApi.send(`host/events/${id}`)
  ).body;
  expect(event.sessions).toHaveLength(2);
  const draft = async (hall: string) => {
    const saved = await ownApi.send("host/events", {
      version: null,
      poster: null,
      data: {
        title: `Late Show ${run}`,
        description: "Afterwards.",
        category: "other",
        venue_name: ` ${venue.toUpperCase()} `,
        address: "Lake Road",
        city: "dhaka",
        hall,
        starts_at: "2099-05-01T21:00",
        ends_at: "2099-05-01T23:00",
        ticket_name: "Entry",
        price: 0,
        capacity: 10,
      },
    });
    expect(saved.status, saved.text).toBe(201);
    const { id, version } = saved.body.event;
    return ownApi.send(`host/events/${id}/submit`, {
      version,
      action: "submit",
    });
  };
  const taken = await draft("hall  2");
  expect(taken).toMatchObject({
    status: 409,
    body: {
      error:
        "Hall conflict (Dhaka time). Overlapping another event in the same hall: 1 May 2099, 21:00.",
    },
  });
  expect((await draft("Hall 3")).status).toBe(200);

  const customer = await another(browser, person(people, "customer"));
  await customer.goto(`/events/${event.slug}`);
  await expect(customer.getByText(`${venue}, Hall 2`)).toBeVisible();
  await ready(customer);
  const showtimes = customer.getByRole("group", {
    name: "Session (Asia/Dhaka)",
  });
  await expect(showtimes.getByRole("radio")).toHaveCount(2);
  await showtimes.getByRole("radio", { name: /, 20:00$/ }).check();
  await customer.getByRole("spinbutton", { name: "Entry quantity" }).fill("2");
  await button(customer, "Continue to checkout").click();
  await expect(customer).toHaveURL(/\/checkout\/[0-9a-f-]+$/);
  await expect(customer.getByText(/20:00/).first()).toBeVisible();
  await customer.context().close();

  // Somebody holds tickets for it now, so it has to stay.
  await host.goto(`/host/events/${id}`);
  await ready(host);
  await button(host, "Remove showtime 2").click();
  await button(host, "Save draft").click();
  await expect(status(host)).toContainText(
    /The showtime on 1 May 2099, 20:00 .* cannot be removed\./,
  );
});

test("an early-bird ticket that has ended, and a limit per customer", async ({
  page: host,
  browser,
  request,
}) => {
  const people = await seed(request);
  const run = people.event_id.slice(0, 8);
  const title = `Early Songs ${run}`;
  const form = await start(host, people, title, `Courtyard ${run}`);
  await form.times(1, "2099-06-01T18:00", "2099-06-01T20:00");
  await form.ticket(1, "Early bird", "200");
  await form
    .row("Ticket type 1")
    .getByLabel("Sale ends (Asia/Dhaka)")
    .fill("2026-01-10T18:00");
  await button(host, "Add a ticket type").click();
  await form.ticket(2, "Regular", "350");
  await form.field("Most tickets per customer").fill("3");
  const id = await save(host);
  await submit(host);
  expect((await approve(request, people, id)).status).toBe(200);

  const buyer = await apiAs(request, person(people, "customer"));
  const ownApi = await apiAs(request, person(people, "host"));
  const { event }: { event: EventDetail } = (
    await ownApi.send(`host/events/${id}`)
  ).body;
  const customer = await another(browser, person(people, "customer"));
  await customer.goto(`/events?q=${encodeURIComponent(title)}`);
  await expect(customer.getByText("From BDT 350").first()).toBeVisible();
  await customer.goto(`/events/${event.slug}`);
  await ready(customer);
  await expect(
    customer.getByText("Up to 3 tickets for each customer."),
  ).toBeVisible();
  await expect(customer.getByText("Sale ended").first()).toBeVisible();
  const amount = (name: string) =>
    customer.getByRole("spinbutton", { name: `${name} quantity` });
  await expect(amount("Early bird")).toBeDisabled();
  await amount("Regular").fill("2");
  await button(customer, "Continue to checkout").click();
  await expect(customer).toHaveURL(/\/checkout\/[0-9a-f-]+$/);

  // The site says no as well when the page is left out, and says why.
  const ask = (n: number, quantity: number) =>
    buyer.send("reservations", {
      session_id: event.sessions[0].id,
      idempotency_key: randomUUID(),
      seat_ids: [],
      general_admission: [{ category_id: event.tickets[n].id, quantity }],
    });
  expect(await ask(0, 1)).toMatchObject({
    status: 409,
    body: {
      error: "The sale has ended: Early bird. Choose another ticket type.",
    },
  });
  expect(await ask(1, 2)).toMatchObject({
    status: 409,
    body: {
      error:
        "This is over the limit. One customer can have up to 3 tickets for this event, and you have 2 already.",
    },
  });
  // The customer reads the same on the page.
  await customer.goto(`/events/${event.slug}`);
  await ready(customer);
  await amount("Regular").fill("3");
  await button(customer, "Continue to checkout").click();
  await expect(
    customer.getByText("This is over the limit.", { exact: false }),
  ).toBeVisible();
  await customer.context().close();
});
