import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

/** The page asks for a newer booking every five seconds. Holding that answer
    back lets a test move the clock without the lab setting it again. */
const holdRefreshes = (page: Page) =>
  page.route(/[?&]_rsc=/, () => new Promise<void>(() => {}));

const payNow = (page: Page) =>
  page.getByRole("button", { name: /^Pay BDT\s2,\d{3}\.00$/ });

test("pays with the keyboard alone and is taken to each next step", async ({
  page,
}) => {
  await open(page, "/lab/checkout-pending");
  const payment = page.getByRole("region", { name: "Payment" });
  await expect(payment.getByText("BDT 2,750", { exact: true })).toHaveCount(1);
  const start = page.getByRole("button", { name: "Continue to payment" });
  await expect(start).toBeDisabled();
  await page.getByRole("checkbox", { name: /I accept the/ }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(start).toBeFocused();
  await page.keyboard.press("Enter");

  const ways = page.getByRole("heading", { name: "How do you want to pay?" });
  await expect(ways).toBeFocused();
  // The three ways, then the accounts of one, then the button. No text field.
  await expect(payment.getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tab", { name: "Card" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("radio", { name: /Card ending 4242/ }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expect(payNow(page)).toBeFocused();
  await page.keyboard.press("Enter");
  const refused = page.locator("[data-slot=notice]:focus");
  await expect(refused).toContainText("The bank declined this card.");
  await expect(refused).toContainText(
    "Nothing was charged, and your tickets are still held",
  );

  await page.getByRole("button", { name: "Try another way to pay" }).focus();
  await page.keyboard.press("Enter");
  await expect(ways).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Mobile wallet" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("radio", { name: /Wallet ending 0001/ }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Your tickets are ready" }),
  ).toBeFocused();
  await expect(page.getByText("Status: confirmed")).toBeVisible();
  // Even on a short phone the ticket slides out where it can be seen.
  await expect(page.locator(".ticket-out")).toBeInViewport();
  await expect(page.getByText("Paid with wallet ending 0001")).toBeVisible();
  for (const name of ["View and download tickets", "View receipt"])
    await expect(page.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await fits(page);
});

test("celebrates once, and only when payment happens on this page", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "/lab/checkout-confirmed");
  await expect(page.locator(".stub-torn")).toHaveCount(1);
  await expect(page.locator(".stub-tearing, .ticket-out")).toHaveCount(0);
  await open(page, "/lab/checkout-paying");
  await payNow(page).click();
  await expect(page.locator(".ticket-out")).toHaveCount(1);
  const time = await page
    .locator(".ticket-out")
    .evaluate((ticket) =>
      Math.max(
        ...ticket
          .getAnimations()
          .map((a) => Number(a.effect!.getComputedTiming().endTime)),
      ),
    );
  expect(time).toBeGreaterThan(300);
  expect(time).toBeLessThanOrEqual(700);
});

test("shows the ticket at once when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/checkout-paying");
  await payNow(page).click();
  const time = await page
    .locator(".ticket-out")
    .evaluate((ticket) =>
      Math.max(
        0,
        ...ticket
          .getAnimations()
          .map((a) => Number(a.effect!.getComputedTiming().endTime)),
      ),
    );
  expect(time).toBeLessThan(1);
});

test("says the time left at 5, 2 and 1 minutes and offers the seats again", async ({
  page,
}) => {
  await holdRefreshes(page);
  await page.clock.install();
  await open(page, "/lab/checkout-pending");
  const timer = page.getByRole("timer", { name: "Reservation time remaining" });
  const spoken = page.getByRole("status").filter({ hasText: "left to pay" });
  await expect(timer).toHaveText(/8:\d\d/);
  await expect(spoken).toHaveCount(0);
  await page.clock.fastForward("03:30");
  await expect(spoken).toHaveText("5 minutes left to pay.");
  await expect(timer).not.toHaveClass(/text-urgent/);
  await page.clock.fastForward("03:00");
  await expect(spoken).toHaveText("2 minutes left to pay.");
  await expect(timer).toHaveClass(/text-urgent/);
  await page.clock.fastForward("01:00");
  await expect(spoken).toHaveText("1 minute left to pay.");
  await page.getByRole("checkbox", { name: /I accept the/ }).focus();
  await page.clock.fastForward("01:00");

  await expect(
    page.getByRole("heading", { name: "Your hold has ended" }),
  ).toBeFocused();
  await expect(page.getByText("Nothing was charged")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue to payment" }),
  ).toHaveCount(0);
  const again = page.getByRole("link", { name: "Choose the same seats again" });
  await expect(again).toHaveAttribute("href", /\?session=[^#]+#tickets$/);
});

test("goes back to the same seats after a hold has ended", async ({ page }) => {
  await open(page, "/lab/checkout-expired");
  await page.getByRole("link", { name: "Choose the same seats again" }).click();
  await expect(page).toHaveURL(/\/lab\/event\?/);
  // The hall seats and the standing ticket are still chosen.
  await expect(
    page.getByRole("grid").locator("[aria-pressed=true]"),
  ).toHaveCount(2);
  await expect(page.getByLabel("Standing floor quantity")).toHaveValue("1");
});

test("keeps an error about the code beside the code", async ({ page }) => {
  await open(page, "/lab/checkout-pending");
  const code = page.getByLabel("Promo code", { exact: true });
  await expect(code).toHaveAccessibleDescription("MONSOON takes BDT 250 off.");
  await code.fill("NOPE");
  await page.keyboard.press("Enter");
  await expect(code).toHaveAccessibleDescription(
    "This promo code cannot be used for this order.",
  );
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Apply", exact: true }),
  ).toBeFocused();
});

test("does not invite a second payment while one is under review", async ({
  page,
}) => {
  await open(page, "/lab/checkout-review");
  await expect(page.getByText("Payment needs review")).toBeVisible();
  await expect(page.getByText(/please do not pay again/)).toBeVisible();
  await expect(page.getByText(/nothing was charged/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /again/ })).toHaveCount(0);
});

test("explains a canceled session and a released reservation", async ({
  page,
}) => {
  await open(page, "/lab/checkout-session-canceled");
  await expect(
    page.getByRole("heading", { name: "This session is canceled" }),
  ).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /payment/ })).toHaveCount(0);
  await open(page, "/lab/checkout-pending");
  await page.getByRole("button", { name: "Release reservation" }).click();
  await expect(
    page.getByRole("heading", { name: "Reservation released" }),
  ).toBeFocused();
  await expect(page.getByText("Status: canceled")).toBeVisible();
  await fits(page);
});
