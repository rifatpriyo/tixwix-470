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
    account: "/dashboard",
    "my tickets": "/dashboard/tickets",
    "my waitlist": "/dashboard/waitlist",
    notifications: "/dashboard/notifications",
    "host application": "/dashboard/host-application",
    checkout: `/checkout/${bookings.hold.id}`,
    confirmation: `/checkout/${bookings.film.id}`,
    tickets: `/checkout/${bookings.theatre.id}/tickets`,
    "a moved session": `/checkout/${bookings.moved.id}/tickets`,
  });
});
test("a host's pages have no accessibility faults", async ({ page }) => {
  const { events } = world;
  await as(page, "host");
  await scan(page, {
    "host dashboard": "/host",
    "new event": "/host/events/new",
    "a draft": `/host/events/${events.draft.id}`,
    "a returned event": `/host/events/${events.returned.id}`,
    "schedule and refunds": `/host/events/${events["the-last-ferry"].id}/operations`,
    "promo campaigns": `/manage/events/${events["the-last-ferry"].id}/promos`,
    "ticket check-in": "/check-in",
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
    "payment reconciliation": "/admin/payments",
    "refunds and notifications": "/admin/post-purchase",
  });
});
