import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });
const words = "These are records only. TixWix does not move real money.";

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

test("requests everything that can be paid, once", async ({ page }) => {
  await open(page, "/lab/earnings");
  await fits(page);
  await expect(page.getByText(words)).toBeVisible();
  const payouts = page.getByRole("table", { name: "Your payouts" });
  await expect(payouts.getByRole("row")).toHaveCount(4);
  await expect(payouts).toContainText("Reference: bKash TRX 9F4K2M7Q");
  await expect(payouts).toContainText("does not match your organizer name");
  await button(page, "Request payout").focus();
  await page.keyboard.press("Enter");
  // 13,750.50 less 875 is 12,875.50, and five percent of it is 643.78.
  const news = page.getByRole("status");
  await expect(news).toHaveText(
    "You requested BDT 12,231.72. An administrator decides next.",
  );
  await expect(payouts.getByRole("row")).toHaveCount(5);
  await expect(button(page, "Request payout")).toBeDisabled();
  await expect(news).toBeFocused();
});

test("has nothing to request below zero or without sales", async ({ page }) => {
  await open(page, "/lab/earnings-below");
  await expect(page.getByText(/this is below zero/)).toBeVisible();
  await expect(button(page, "Request payout")).toBeDisabled();
  await open(page, "/lab/earnings-empty");
  await expect(button(page, "Request payout")).toBeDisabled();
  await expect(page.getByText("No payouts yet")).toBeVisible();
});

test("an administrator needs a reference or a note, and not their own payout", async ({
  page,
}) => {
  await open(page, "/lab/settlements");
  await fits(page);
  await expect(page.getByText(words)).toBeVisible();
  const cases = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({
      has: page.getByRole("heading"),
    });
  await expect(cases).toHaveCount(3);
  const first = cases.filter({ hasText: "Tin Roof Collective" });
  await first.getByRole("button", { name: /^Approve/ }).focus();
  await page.keyboard.press("Enter");
  const reference = first.getByLabel("Payment reference");
  await expect(reference).toBeFocused();
  await expect(first).toContainText("Enter the payment reference.");
  await reference.fill("Bank 118");
  await page.keyboard.press("Enter");
  await expect(cases).toHaveCount(2);
  const news = page.getByText(/^The payout of BDT/);
  await expect(news).toBeFocused();
  await expect(news).toContainText("to Tin Roof Collective was approved.");

  const second = cases.filter({ hasText: "নদীর ধারের গান" });
  await second.getByRole("button", { name: /^Reject/ }).click();
  await expect(second.getByLabel("Note for the host")).toBeFocused();
  await second.getByLabel("Note for the host").fill("Wrong account.");
  await second.getByRole("button", { name: /^Reject/ }).click();
  await expect(news).toContainText("was rejected.");

  await expect(cases).toHaveCount(1);
  await expect(cases).toContainText("This is your own payout.");
  await expect(cases.getByRole("button")).toHaveCount(0);
  await page.getByRole("link", { name: "Decided" }).click();
  await expect(
    page.getByRole("table", { name: "Decided payouts" }),
  ).toContainText("bKash TRX 9F4K2M7Q");
});

test("says that somebody else was faster", async ({ page }) => {
  await open(page, "/lab/settlements?late=1");
  await page.getByLabel("Payment reference").first().fill("Bank 118");
  await page
    .getByRole("button", { name: /^Approve/ })
    .first()
    .click();
  await expect(page.getByText(/was not changed/)).toContainText(
    "This payout has already been decided.",
  );
});
