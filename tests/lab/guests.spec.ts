import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

test("invites a guest with the keyboard, says what is wrong, and withdraws", async ({
  page,
}) => {
  await open(page, "/lab/guests");
  await fits(page);
  const list = page.getByRole("table", { name: "Guests" });
  const news = page
    .getByRole("region", { name: "Invite a guest" })
    .getByRole("status");
  await expect(list.getByRole("row")).toHaveCount(7);
  await expect(page.getByText("12 of 24 places promised")).toBeVisible();

  await button(page, "Invite guest").focus();
  await page.keyboard.press("Enter");
  const email = page.getByLabel("Email address");
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await email.fill("refused@example.com");
  await page.getByLabel("Ticket limit").fill("21");
  await page.getByLabel(/^Reply by/).fill("2099-01-01T18:00");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Ticket limit")).toBeFocused();
  await expect(page.getByText("Enter 20 or less.")).toBeVisible();
  await page.getByLabel("Ticket limit").fill("3");
  await page.keyboard.press("Enter");
  await expect(news).toHaveText(
    "Only 2 places are left to give away for this event.",
  );
  await expect(email).toHaveValue("refused@example.com");

  await email.fill("new.guest@example.com");
  await page.keyboard.press("Enter");
  await expect(news).toHaveText(
    "Invited new.guest@example.com. Now send them the event’s link.",
  );
  await expect(email).toHaveValue("");
  // Ready for the next guest.
  await expect(email).toBeFocused();
  const added = list.getByRole("row").filter({ hasText: "new.guest@" });
  await expect(added).toContainText("Waiting for a reply");
  await expect(page.getByText("15 of 24 places promised")).toBeVisible();

  const withdraw = button(
    page,
    "Withdraw the invitation of new.guest@example.com",
  );
  await expect(withdraw).toBeEnabled();
  await withdraw.focus();
  await page.keyboard.press("Enter");
  await expect(added).toContainText("Withdrawn");
  await expect(
    page.getByRole("heading", { name: "Guests", exact: true }),
  ).toBeFocused();
  await expect(added.getByRole("button")).toHaveCount(0);
  // Somebody who has tickets cannot be taken off the list.
  const buyer = list.getByRole("row").filter({ hasText: "arif@" });
  await expect(buyer).toContainText("Has tickets");
  await expect(buyer.getByRole("button")).toHaveCount(0);
});

test("a guest accepts, and goes on to the seats", async ({ page }) => {
  await open(page, "/lab/private-open");
  await fits(page);
  const invitation = page.getByRole("region", { name: "You are invited" });
  await expect(invitation).toContainText("Accept to buy up to 4 tickets.");
  await expect(page.getByRole("button", { name: /available$/ })).toHaveCount(0);
  await button(page, "Accept invitation").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "You accepted the invitation" }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { name: /available$/ }).first(),
  ).toBeVisible();
});

test("a guest declines, and nobody else gets a way to buy", async ({
  page,
}) => {
  await open(page, "/lab/private-open");
  await button(page, "Decline").click();
  await expect(
    page.getByRole("heading", { name: "You declined the invitation" }),
  ).toBeFocused();
  for (const screen of ["private-declined", "private-host"]) {
    await open(page, `/lab/${screen}`);
    await expect(page.getByText("Private event").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /available$|Accept/ }),
    ).toHaveCount(0);
  }
  await expect(page.getByText("Only for guests")).toBeVisible();
});

test("an invitation that could not be answered keeps its buttons", async ({
  page,
}) => {
  await open(page, "/lab/private-open?answer=offline");
  await button(page, "Accept invitation").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Could not reach TixWix. Try again.",
  );
  await expect(button(page, "Accept invitation")).toBeFocused();
});

test("the editor says who can see an event", async ({ page }) => {
  // A database without the migration has no such choice.
  await open(page, "/lab/editor-draft");
  await expect(page.getByRole("radio", { name: /^Private/ })).toHaveCount(0);
  await open(page, "/lab/editor-private");
  await expect(page.getByRole("radio", { name: /^Private/ })).toBeChecked();
  await page.getByRole("radio", { name: /^Public/ }).check();
  await expect(page.getByRole("radio", { name: /^Private/ })).not.toBeChecked();
});
