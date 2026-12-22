import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import jsqr from "jsqr";
import sharp from "sharp";
import type { TestUser } from "../support/event-users";

const standIn = "http://127.0.0.1:54390";
type Seed = { event_id: string; slug: string; users: TestUser[] };
/** An event of its own for each test, with people nobody else signs in as. */
const seed = async (request: APIRequestContext): Promise<Seed> =>
  (await request.post(`${standIn}/stand-in/seed`)).json();
const person = ({ users }: Seed, role: string) =>
  users.find((user) => user.role === role)!;

const seat = (page: Page, name: string, state = "available") =>
  page.getByRole("button", { name: `${name}, ${state}`, exact: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const pay = (page: Page) =>
  page.getByRole("checkbox", { name: /I accept the refund policy/ });

async function signIn(page: Page, { email, password }: TestUser) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
async function scan(target: Locator) {
  const { data, info } = await sharp(await target.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsqr(new Uint8ClampedArray(data), info.width, info.height)?.data;
}
const fits = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
/** Presses Tab until the control has the focus, as a person would. */
async function reach(page: Page, target: Locator) {
  await expect(target).toBeEnabled();
  for (let press = 0; press < 80; press++) {
    if (await target.evaluate((item) => item === document.activeElement))
      return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}.`);
}
async function use(page: Page, target: Locator, key = "Enter") {
  await reach(page, target);
  await page.keyboard.press(key);
}

test.beforeAll(async ({ request }) => {
  // Never let these tests near a real project.
  const before: string[] = await (
    await request.get(`${standIn}/stand-in/calls`)
  ).json();
  await request.get("/events");
  const after: string[] = await (
    await request.get(`${standIn}/stand-in/calls`)
  ).json();
  expect(after.length).toBeGreaterThan(before.length);
});

test("books, pays, shows a ticket and refunds it with the keyboard alone", async ({
  page,
  request,
}) => {
  const event = await seed(request);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/events/${event.slug}`);
  await expect(page.getByRole("grid")).toBeVisible();

  // Two seats side by side, with the arrow keys.
  const stop = page.getByRole("grid").locator("button[tabindex='0']");
  await reach(page, stop);
  await page.keyboard.press("Control+Home");
  await expect(seat(page, "A1")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  for (const name of ["A3", "A4"])
    await expect(seat(page, name)).toHaveAttribute("aria-pressed", "true");

  // Signing in on the way brings the seats back.
  await use(page, button(page, "Continue to checkout"));
  await use(
    page,
    page.getByRole("main").getByRole("link", { name: /Sign in/ }),
  );
  await expect(page).toHaveURL(/\/login\?next=/);
  const { email, password } = person(event, "customer");
  await reach(page, page.getByLabel("Email address"));
  await page.keyboard.type(email);
  await reach(page, page.getByLabel("Password", { exact: true }));
  await page.keyboard.type(password);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/events/${event.slug}`));
  for (const name of ["A3", "A4"])
    await expect(seat(page, name)).toHaveAttribute("aria-pressed", "true");
  await use(page, button(page, "Continue to checkout"));

  await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+$/);
  await expect(page.getByText("Status: pending")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(/^(10:00|9:\d\d)$/);
  await use(page, pay(page), "Space");
  await use(page, button(page, "Start demo payment"));
  await expect(
    page.getByRole("heading", { name: "How should the demo payment end?" }),
  ).toBeFocused();
  await use(page, button(page, "Simulate failure"));
  await expect(page.locator("[data-slot=notice]:focus")).toContainText(
    "Demo payment failed",
  );
  await use(page, button(page, "Retry demo payment"));
  await expect(
    page.getByRole("heading", { name: "How should the demo payment end?" }),
  ).toBeFocused();
  await use(page, button(page, "Simulate success"));
  await expect(
    page.getByRole("heading", { name: "Your tickets are ready" }),
  ).toBeFocused();
  // The page was not loaded again, so the ticket could slide out.
  await expect(page.locator(".ticket-out")).toBeVisible();

  await use(
    page,
    page.getByRole("link", { name: "View and download tickets" }),
  );
  const code = page.getByRole("button", { name: /Admission QR for Main A3/ });
  await use(page, code);
  await expect(page.getByRole("dialog", { name: "Main A3" })).toBeVisible();
  const booking = new URL(page.url()).pathname.split("/")[2];
  const { tickets } = await (
    await page.request.get(`/api/reservations/${booking}/tickets`)
  ).json();
  expect(await scan(page.getByTestId("door-code"))).toBe(tickets[0].code);
  await page.keyboard.press("Escape");
  await expect(code).toBeFocused();

  await use(page, page.getByRole("checkbox", { name: /Main A3/ }), "Space");
  await use(page, button(page, "Review cancellation"));
  await expect(
    page.getByRole("heading", { name: "Cancel 1 ticket?" }),
  ).toBeFocused();
  await use(page, button(page, "Confirm cancellation"));
  await expect(page.getByText("Refund in progress")).toBeVisible();
  await use(page, button(page, "Simulate success"));
  await expect(
    page.getByText("succeeded · BDT 500 · 1 admissions", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /^Admission QR/ })).toHaveCount(1);
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test("books, pays and shows a ticket by touch", async ({ page, request }) => {
    const event = await seed(request);
    await signIn(page, person(event, "customer"));
    await page.goto(`/events/${event.slug}`);
    await seat(page, "B3").tap();
    await seat(page, "B4").tap();
    await page
      .getByRole("button", { name: "One General admission more" })
      .tap();
    await fits(page);
    await button(page, "Continue to checkout").tap();
    await expect(page.getByText("Status: pending")).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Payment" })
        .getByText("BDT 1,250", { exact: true }),
    ).toHaveCount(1);
    await fits(page);
    await pay(page).tap();
    await button(page, "Start demo payment").tap();
    await button(page, "Simulate success").tap();
    await expect(page.getByText("Demo payment confirmed")).toBeVisible();
    await expect(page.locator(".ticket-out")).toBeInViewport();
    await fits(page);
    await page.getByRole("link", { name: "View and download tickets" }).tap();
    await expect(
      page.getByRole("link", { name: /^Download ticket/ }),
    ).toHaveCount(3);
    await fits(page);
    await page.getByRole("button", { name: /Admission QR for Main B4/ }).tap();
    await expect(page.getByRole("dialog", { name: "Main B4" })).toBeVisible();
    await button(page, "Previous").tap();
    await expect(page.getByRole("dialog", { name: "Main B3" })).toBeVisible();
    expect(await scan(page.getByTestId("door-code"))).toMatch(/^[0-9A-F]{32}$/);
    await button(page, "Close").tap();

    await page.goto("/dashboard/tickets");
    const next = page.getByRole("region", { name: "Upcoming" });
    await expect(next.getByText("3 tickets:")).toBeVisible();
    await fits(page);
  });
});

test("releases seats and takes the same ones again", async ({
  page,
  request,
}) => {
  const event = await seed(request);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, person(event, "customer"));
  await page.goto(`/events/${event.slug}`);
  await seat(page, "C2").click();
  await button(page, "Continue to checkout").click();
  await button(page, "Release reservation").click();
  await expect(page.getByText("Status: canceled")).toBeVisible();
  const first = page.url();
  await page.getByRole("link", { name: "Choose the same seats again" }).click();
  await expect(seat(page, "C2")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Continue to checkout").click();
  await expect(page.getByText("Status: pending")).toBeVisible();
  expect(page.url()).not.toBe(first);
});

test("says which seat somebody else took and suggests the next one", async ({
  browser,
  request,
}) => {
  const event = await seed(request);
  const enter = async (browser: Browser, role: string) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await signIn(page, person(event, role));
    await page.goto(`/events/${event.slug}`);
    await expect(page.getByRole("grid")).toBeVisible();
    return page;
  };
  const [slow, fast] = await Promise.all([
    enter(browser, "customer"),
    enter(browser, "customer_b"),
  ]);
  for (const name of ["B3", "B4"]) await seat(slow, name).click();
  await seat(fast, "B4").click();
  await button(fast, "Continue to checkout").click();
  await expect(fast.getByText("Status: pending")).toBeVisible();

  await expect(seat(slow, "B4", "unavailable")).toBeVisible();
  await expect(
    slow.getByRole("alert").or(slow.getByRole("status")).filter({
      hasText: "B4",
    }),
  ).toBeVisible();
  await expect(seat(slow, "B3")).toHaveAttribute("aria-pressed", "true");
  await button(slow, "Continue to checkout").click();
  await expect(slow.getByText("Status: pending")).toBeVisible();
  await Promise.all([slow.context().close(), fast.context().close()]);
});
