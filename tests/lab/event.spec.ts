import { expect, test } from "@playwright/test";
import { fits, open } from "./open";

test("sessions are a strip of days with time buttons", async ({ page }) => {
  await open(page, "/lab/event-sessions");
  const strip = page.getByRole("group", { name: "Session (Asia/Dhaka)" });
  const times = strip.getByRole("radio");
  await expect(strip.getByRole("combobox")).toHaveCount(0);
  const chosen = strip.getByRole("radio", { checked: true });
  await expect(chosen).toHaveCount(1);
  await expect(chosen).toBeEnabled();
  // Past sessions come first, so the strip starts at the chosen one.
  await strip.scrollIntoViewIfNeeded();
  await expect(chosen).toBeInViewport({ ratio: 0 });
  const first = await chosen.getAttribute("value");
  await expect(
    strip.getByRole("radio", { name: /, ended$/ }).first(),
  ).toBeDisabled();
  await expect(
    strip.getByRole("radio", { name: /, canceled$/ }).first(),
  ).toBeDisabled();
  expect(await times.count()).toBeGreaterThan(10);
  // The keyboard skips closed sessions, and tickets belong to one session.
  const seat = page.getByRole("button", { name: "A2, available" });
  await seat.click();
  await expect(seat).toHaveAttribute("aria-pressed", "true");
  await chosen.focus();
  await page.keyboard.press("ArrowRight");
  await expect(chosen).not.toHaveValue(first!);
  await expect(chosen).toBeEnabled();
  await expect(seat).toHaveAttribute("aria-pressed", "false");
  // The page itself did not scroll sideways.
  await fits(page);
});
test("the calendar link follows the chosen session", async ({ page }) => {
  await open(page, "/lab/event");
  const chosen = page.getByRole("radio", { checked: true });
  const link = page.getByRole("link", { name: "Add to calendar" });
  await expect(link).toHaveAttribute(
    "href",
    `/api/events/lab-0/calendar?session=${await chosen.getAttribute("value")}`,
  );
});
test("the price and next step stay in reach on a phone until the tickets", async ({
  page,
  isMobile,
}) => {
  await open(page, "/lab/event");
  const bar = page.getByTestId("ticket-bar");
  if (!isMobile) return expect(bar).toBeHidden();
  await expect(bar).toBeInViewport();
  await expect(bar).toContainText("From BDT 600");
  await bar.getByRole("link", { name: "Choose seats" }).click();
  await expect(page).toHaveURL(/#tickets$/);
  await expect(
    page.getByRole("heading", { name: "Choose your tickets" }),
  ).toBeInViewport();
  await expect(bar).not.toBeInViewport();
  await expect(bar).toHaveAttribute("inert", "");
});
test("directions search for the full address", async ({ page }) => {
  await open(page, "/lab/event");
  const href = await page
    .getByRole("link", { name: /^Get directions/ })
    .getAttribute("href");
  const url = new URL(href!);
  expect(url.hostname).toBe("www.google.com");
  expect(url.searchParams.get("query")).toBe(
    "Acoustic Hall, 12 Dhanmondi Road, Dhaka",
  );
});
test("an event with every session closed cannot be bought", async ({
  page,
}) => {
  await open(page, "/lab/event-closed");
  await expect(page.getByText("No session is open for booking.")).toBeVisible();
  await expect(page.getByTestId("ticket-bar")).toHaveCount(0);
  await expect(
    page.getByText("This session is no longer accepting reservations."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue to checkout" }),
  ).toBeDisabled();
});
test("only one canvas opens on the event page", async ({ page }) => {
  await open(page, "/lab/event");
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "A2, available" }).click();
  await page.getByRole("button", { name: "Explore 3D seat view" }).click();
  await expect(page.locator("canvas")).toHaveCount(1);
});
