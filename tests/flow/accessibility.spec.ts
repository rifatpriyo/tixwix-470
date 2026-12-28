import { expect, test, type Page } from "@playwright/test";
import { accounts, fillWorld, password } from "../../scripts/demo-world.mjs";
import { faults } from "../support/axe";
import { onlyTheStandIn, standIn } from "./support";

// The real pages, signed in, with the bookings, drafts and queues of
// scripts/demo-world.mjs. It fills the database once, so one worker does it all.
test.describe.configure({ mode: "default" });

let world: Awaited<ReturnType<typeof fillWorld>>;
test.beforeAll(async ({ request, baseURL }) => {
  test.setTimeout(180000);
  await onlyTheStandIn(request);
  world = await fillWorld(standIn, baseURL!);
});

async function scan(page: Page, pages: Record<string, string>) {
  for (const [name, path] of Object.entries(pages))
    await test.step(name, async () => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      for (const theme of ["dark", "light"]) {
        await page
          .locator("html")
          .evaluate((html, value) => (html.dataset.theme = value), theme);
        expect.soft(await faults(page), `${name}, ${theme}`).toEqual([]);
      }
    });
}
async function as(page: Page, who: keyof typeof accounts) {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(accounts[who]);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("a customer's pages have no accessibility faults", async ({ page }) => {
  const { events, bookings } = world;
  await as(page, "customer");
  await scan(page, {
    "an event with seats": `/events/${events["last-ferry-to-barishal"].slug}`,
    "a sold-out event": `/events/${events["supper-club"].slug}`,
    "a private event, accepted": `/events/${events.private.slug}`,
    account: "/dashboard",
    "my tickets": "/dashboard/tickets",
    "my reviews": "/dashboard/reviews",
    "my waitlist": "/dashboard/waitlist",
    "my points": "/dashboard/points",
    notifications: "/dashboard/notifications",
    "host application": "/dashboard/host-application",
    checkout: `/checkout/${bookings.hold.id}`,
    confirmation: `/checkout/${bookings.film.id}`,
    receipt: `/checkout/${bookings.film.id}/receipt`,
    tickets: `/checkout/${bookings.theatre.id}/tickets`,
    "a moved session": `/checkout/${bookings.moved.id}/tickets`,
  });
});
test("the pages about a ticket from somebody else have no accessibility faults", async ({
  page,
}) => {
  const { accepted, waiting } = world.offers;
  await as(page, "guest");
  await scan(page, {
    "an offer to answer": `/transfers/${waiting.id}`,
    "an accepted offer": `/transfers/${accepted.id}`,
    "an offer for somebody else":
      "/transfers/11111111-1111-4111-8111-111111111111",
    "a ticket from somebody else": `/tickets/${accepted.ticket_id}`,
    "a ticket that is not theirs": `/tickets/${waiting.ticket_id}`,
    "a private event, invited": `/events/${world.events.private.slug}`,
    "account with an offer": "/dashboard",
    "my tickets with an offer": "/dashboard/tickets",
    "notifications about tickets": "/dashboard/notifications",
  });
  await page.context().clearCookies();
  await as(page, "customer");
  await scan(page, { "an offer I made": `/transfers/${waiting.id}` });
});
test("a host's pages have no accessibility faults", async ({ page }) => {
  const { events } = world;
  await as(page, "host");
  await scan(page, {
    "host dashboard": "/host",
    "new event": "/host/events/new",
    "a draft": `/host/events/${events.draft.id}`,
    "an event with lists": `/host/events/${events.sales.id}`,
    "a returned event": `/host/events/${events.returned.id}`,
    "schedule and refunds": `/host/events/${events["the-last-ferry"].id}/operations`,
    "promo campaigns": `/manage/events/${events["the-last-ferry"].id}/promos`,
    "questions and rules": `/host/events/${events["the-last-ferry"].id}/knowledge`,
    "ticket check-in": "/check-in",
    "the guests of a private event": `/host/events/${events.private.id}/guests`,
    "the guests of a public event": `/host/events/${events["the-last-ferry"].id}/guests`,
    earnings: "/host/earnings",
    "a rejected payout": `/host/earnings/${world.payouts.rejected.id}`,
    "a requested payout": `/host/earnings/${world.payouts.requested.id}`,
    complaints: "/host/complaints",
    "a report about all events": "/host/reports",
    "a report about one event": `/host/reports?event=${events["the-last-ferry"].id}`,
    "a report without anything": "/host/reports?from=2020-01-01&to=2020-01-31",
  });
});
test("an administrator's pages have no accessibility faults", async ({
  page,
}) => {
  await as(page, "admin");
  await scan(page, {
    "review events": "/admin/events",
    "review event": `/admin/events/${world.events.pending.id}`,
    "review applications": "/admin/host-applications",
    "reported reviews": "/admin/reviews",
    "hidden reviews": "/admin/reviews?list=hidden",
    "payment reconciliation": "/admin/payments",
    settlements: "/admin/settlements",
    "a statement": `/admin/settlements/${world.payouts.requested.id}`,
    "complaint cases": "/admin/complaints",
    "closed complaint cases": "/admin/complaints?list=closed",
    "decided settlements": "/admin/settlements?list=decided",
    "a private event without an invitation": `/events/${world.events.private.slug}`,
    "refunds and notifications": "/admin/post-purchase",
  });
});
