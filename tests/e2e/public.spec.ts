import { test, expect } from "@playwright/test";

test("landing and authentication screens are usable without horizontal overflow", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Be part of/ })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Become a host", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/later release/)).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/landing-${info.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/register");
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
  await page.screenshot({
    path: `test-results/register-${info.project.name}.png`,
    fullPage: true,
  });
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Sign in to TixWix" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("visitors are redirected from all protected pages", async ({ page }) => {
  for (const path of [
    "/checkout/11111111-1111-4111-8111-111111111111",
    "/checkout/11111111-1111-4111-8111-111111111111/tickets",
    "/dashboard/tickets",
    "/dashboard/waitlist",
    "/dashboard/notifications",
    "/host/events/11111111-1111-4111-8111-111111111111/operations",
    "/admin/post-purchase",
    "/check-in",
    "/manage/events/11111111-1111-4111-8111-111111111111/promos",
    "/admin/payments",
    "/dashboard",
    "/dashboard/host-application",
    "/host",
    "/admin/host-applications",
    "/host/events/new",
    "/admin/events",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});
test("a ticket offer says the same for every link, and leads back to it", async ({
  page,
  request,
}) => {
  const texts = [];
  for (const id of [
    "11111111-1111-4111-8111-111111111111",
    "22222222-2222-4222-8222-222222222222",
    "no-id-at-all",
  ]) {
    const response = await page.goto(`/transfers/${id}`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["cache-control"]).toContain("no-store");
    await expect(page.locator("meta[name=robots]")).toHaveAttribute(
      "content",
      "noindex",
    );
    const main = page.getByRole("main");
    texts.push(`${await page.title()} ${await main.innerText()}`);
    const back = `?next=${encodeURIComponent(`/transfers/${id}`)}`;
    await expect(main.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      `/login${back}`,
    );
    await expect(
      main.getByRole("link", { name: "Create account" }),
    ).toHaveAttribute("href", `/register${back}`);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(new Set(texts).size).toBe(1);
  expect(texts[0]).toContain("A ticket may be waiting for you");
  // The page of a ticket remembers the way back too, and shows nothing.
  const ticket = "/tickets/11111111-1111-4111-8111-111111111111";
  await page.goto(ticket);
  await expect(page).toHaveURL(
    new RegExp(`/login\\?next=${encodeURIComponent(ticket)}$`),
  );
  for (const path of [
    "/api/transfers",
    "/api/transfers/11111111-1111-4111-8111-111111111111",
  ])
    expect((await request.get(path)).status()).toBe(401);
});
test("protected JSON APIs reject anonymous users and do not cache private responses", async ({
  request,
}) => {
  for (const path of [
    "/api/reservations/11111111-1111-4111-8111-111111111111",
    "/api/reservations/11111111-1111-4111-8111-111111111111/tickets",
    "/api/tickets",
    "/api/reservations/11111111-1111-4111-8111-111111111111/care",
    "/api/host/events/11111111-1111-4111-8111-111111111111/operations",
    "/api/admin/post-purchase",
    "/api/waitlist",
    "/api/notifications",
    "/api/tickets/11111111-1111-4111-8111-111111111111/download",
    "/api/admission/events",
    "/api/admin/payments/reconciliation",
    "/api/me",
    "/api/host",
    "/api/host-applications",
    "/api/admin/host-applications",
    "/api/host/events",
    "/api/admin/events",
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
test("event filters are labelled and preserved in the URL", async ({
  page,
}) => {
  await page.goto(
    "/events?q=Unplugged&category=concert&location=Dhaka&date=2099-12-20",
  );
  await expect(page.getByLabel("Search by title")).toHaveValue("Unplugged");
  await expect(page.getByLabel("Category", { exact: true })).toHaveValue(
    "concert",
  );
  await expect(page.getByLabel("Location (city)")).toHaveValue("Dhaka");
  await expect(page.getByLabel("Date (Asia/Dhaka)")).toHaveValue("2099-12-20");
  await page.reload();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("an event the public cannot see is a real 404 everywhere", async ({
  page,
  request,
}) => {
  const response = await page.goto("/events/no-such-event");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("link", { name: /events/i })).not.toHaveCount(0);
  for (const path of [
    "/events/no-such-event/opengraph-image",
    "/api/events/no-such-event/calendar",
  ]) {
    const hidden = await request.get(path);
    // 503 only when Supabase is not configured at all.
    expect([404, 503]).toContain(hidden.status());
    expect(hidden.headers()["cache-control"]).toContain("private");
  }
});
test("registration rejects forged roles and cross-origin requests", async ({
  request,
}) => {
  const data = {
    display_name: "Test",
    email: "test@example.com",
    password: "long-password",
    role: "admin",
  };
  const invalid = await request.post("/api/auth/register", {
    data,
    headers: { origin: "http://127.0.0.1:3000" },
  });
  expect(invalid.status()).toBe(422);
  const crossSite = await request.post("/api/auth/login", {
    data: {},
    headers: { origin: "https://evil.example" },
  });
  expect(crossSite.status()).toBe(403);
});
test("confirmation callbacks reject invalid links and external destinations", async ({
  page,
}) => {
  await page.goto("/auth/callback?next=https://evil.example");
  await expect(page).toHaveURL(/\/login\?error=(confirmation|setup)$/);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
});
