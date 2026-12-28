import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });
const words = "Test mode: no money is transferred.";

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

test("shows what it will do, and requests everything once", async ({
  page,
}) => {
  await open(page, "/lab/earnings");
  await fits(page);
  await expect(page.getByText(words)).toBeVisible();
  const payouts = page.getByRole("table", { name: "Your payouts" });
  await expect(payouts.getByRole("row")).toHaveCount(4);
  await expect(payouts).toContainText("Reference: TWP-20261204-7K3Q9D");
  await expect(payouts).toContainText("does not match your organizer name");
  await button(page, "Request payout").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Request this payout?" }),
  ).toBeFocused();
  // 13,750.50 less 875 is 12,875.50, and five percent of it is 643.78.
  const due = page.getByRole("region", { name: "Available to pay out" });
  await expect(due).toContainText("BDT 643.78");
  await expect(due).toContainText("City Bank, ending 4821");
  await button(page, "Confirm request").focus();
  await page.keyboard.press("Enter");
  const news = page.getByRole("status");
  await expect(news).toHaveText(
    "You requested BDT 12,231.72. An administrator checks it next.",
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

test("needs an account first, and keeps only its last 4 digits", async ({
  page,
}) => {
  await open(page, "/lab/earnings-no-account");
  await button(page, "Request payout").click();
  await expect(page.getByLabel("Name of the account holder")).toBeFocused();
  await expect(
    page.getByText("Add a payout account below first."),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Mobile wallet" }).check();
  await page.getByLabel("Name of the account holder").fill("Nadia Rahman");
  await page.getByLabel("Name of the wallet").fill("My wallet");
  const digits = page.getByLabel("Last 4 digits of the account number");
  await digits.fill("01712345678");
  await button(page, "Save account").click();
  await expect(digits).toBeFocused();
  await expect(digits).toHaveAccessibleDescription(/only the last 4 digits/);
  await digits.fill("5678");
  await button(page, "Save account").click();
  await expect(button(page, "Change account")).toBeFocused();
  await expect(
    page.getByRole("region", { name: "Payout account" }),
  ).toContainText("My wallet, ending 5678");
  await button(page, "Request payout").click();
  await expect(
    page.getByRole("heading", { name: "Request this payout?" }),
  ).toBeFocused();
});

test("an administrator confirms a payment or writes a note, and not for their own payout", async ({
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
  await expect(first.getByRole("heading", { name: /^Pay BDT/ })).toBeFocused();
  await expect(first).toContainText("City Bank, ending 4821");
  await first.getByRole("button", { name: "Confirm payment" }).focus();
  await page.keyboard.press("Enter");
  await expect(cases).toHaveCount(2);
  const news = page.getByText(/^The payout of BDT/);
  await expect(news).toBeFocused();
  await expect(news).toContainText("to Tin Roof Collective was paid.");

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
  ).toContainText("TWP-20261204-7K3Q9D");
});

test("says that somebody else was faster", async ({ page }) => {
  await open(page, "/lab/settlements?late=1");
  await page
    .getByRole("button", { name: /^Approve/ })
    .first()
    .click();
  await button(page, "Confirm payment").click();
  await expect(page.getByText(/was not changed/)).toContainText(
    "This payout has already been decided.",
  );
});
