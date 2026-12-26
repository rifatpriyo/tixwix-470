import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const card = (page: Page, name: string) =>
  page.getByRole("region", { name: "Tickets" }).getByRole("listitem", { name });
const code = (page: Page) =>
  page.getByRole("img", { name: "Admission QR for Main D5" });

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

test("sends a ticket and takes it back with the keyboard alone", async ({
  page,
}) => {
  await open(page, "/lab/tickets-valid");
  await button(page, "Send ticket 1").focus();
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "Send ticket" });
  await expect(form).toContainText("Main D5");
  await expect(form).toContainText("Refunds still go to you");
  const address = form.getByLabel("Their email address");
  await expect(address).toBeFocused();

  // What is wrong stands beside the field, and the field has the focus again.
  await page.keyboard.type("arif at example");
  await page.keyboard.press("Enter");
  await expect(form.getByText("Enter a valid email address.")).toBeVisible();
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await expect(address).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Arif@example.com");
  await page.keyboard.press("Tab");
  await expect(form.getByRole("button", { name: "Go back" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  const sent = page.getByRole("dialog", {
    name: "Waiting for arif@example.com",
  });
  await expect(
    sent.getByRole("heading", { name: "Waiting for arif@example.com" }),
  ).toBeFocused();
  await expect(sent.getByRole("status").first()).toHaveText(
    "The offer is made.",
  );
  await expect(sent).toContainText(
    "TixWix can only tell somebody who has an account",
  );
  await page.keyboard.press("Tab");
  await expect(sent.getByRole("button", { name: "Share link" })).toBeFocused();
  await page.keyboard.press("Escape");

  // The card took over: its button is gone, and what replaced it has the focus.
  await expect(sent).toHaveCount(0);
  await expect(
    card(page, "Main D5").getByText("Waiting for arif@example.com"),
  ).toBeFocused();
  await expect(button(page, "Send ticket 1")).toHaveCount(0);
  await expect(code(page)).toBeVisible();

  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(button(page, "Take offer back for ticket 1")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "Send ticket 1")).toBeFocused();
  await expect(card(page, "Main D5").getByRole("status").last()).toHaveText(
    "You took the offer back.",
  );
  await page.keyboard.press("Enter");
  await expect(address).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(button(page, "Send ticket 1")).toBeFocused();
});

test.describe("by touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("sends a ticket and takes it back in the same dialog", async ({
    page,
  }) => {
    await open(page, "/lab/tickets-valid");
    await button(page, "Send ticket 3").tap();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Standing floor · Admission 1");
    await dialog.getByLabel("Their email address").fill("arif@example.com");
    await fits(page);
    await button(page, "Send offer").tap();
    await expect(dialog).toHaveAccessibleName("Waiting for arif@example.com");
    for (const name of ["Share link", "Take offer back"])
      expect(
        (await dialog.getByRole("button", { name }).boundingBox())!.height,
      ).toBeGreaterThanOrEqual(44);
    await dialog.getByRole("button", { name: "Take offer back" }).tap();
    await expect(dialog).toHaveCount(0);
    await expect(button(page, "Send ticket 3")).toBeFocused();
    await fits(page);
  });
});

test("says why an offer was refused, and keeps the address", async ({
  page,
}) => {
  await open(page, "/lab/send-refused");
  const dialog = page.getByRole("dialog", { name: "Send ticket" });
  await expect(dialog.getByRole("alert")).toHaveText(
    "You have offered this ticket five times in a day. Try again tomorrow.",
  );
  const address = dialog.getByLabel("Their email address");
  await expect(address).toHaveValue("refused@example.com");
  await expect(address).toBeFocused();
  await dialog.getByRole("button", { name: "Go back" }).click();
  await expect(button(page, "Send ticket 1")).toBeFocused();
  // It is not still there the next time.
  await button(page, "Send ticket 1").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("cannot be sent twice while it is on its way", async ({ page }) => {
  await open(page, "/lab/send-sending");
  await expect(button(page, "Sending…")).toBeDisabled();
});

test("shares the link of the offer, not of the page", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.title = text;
        },
      },
    });
  });
  await open(page, "/lab/tickets-sent");
  await button(page, "Share link for ticket 3").click();
  await expect(page).toHaveTitle(/^http.+\/transfers\/1ab0000e-[0-9a-f-]+$/);
  await expect(page.getByText("Link copied")).toBeVisible();
});

test("shows the link when nothing can copy it", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["share", "clipboard"])
      Object.defineProperty(navigator, name, { value: undefined });
  });
  await open(page, "/lab/tickets-sent");
  await button(page, "Share link for ticket 3").click();
  await expect(
    page.getByText(/^Copy this link: http.+\/transfers\/1ab/),
  ).toBeVisible();
  await fits(page);
});

test("tells a waiting ticket from one that was passed on", async ({ page }) => {
  await open(page, "/lab/tickets-sent");
  const waiting = card(page, "Standing floor · Admission 1");
  await expect(waiting.getByText("Waiting for arif@example.com")).toBeVisible();
  await expect(waiting.getByRole("img", { name: /QR/ })).toBeVisible();
  await expect(button(page, "Download ticket 3")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Download ticket 3" }),
  ).toBeVisible();
  const passed = card(page, "Main D6");
  await expect(passed.getByText("Passed on", { exact: true })).toBeVisible();
  await expect(passed).toContainText("rupa@example.com");
  await expect(passed.getByRole("img", { name: /QR/ })).toHaveCount(0);
  await expect(passed.getByRole("link")).toHaveCount(0);
  await expect(passed.getByRole("button")).toHaveCount(0);
  // Refunds: the reason for one, and what else ends for the other.
  const care = page.getByRole("region", { name: "Changes and refunds" });
  await expect(care.getByText("You passed this ticket on.")).toBeVisible();
  await care.getByRole("checkbox", { name: /Main D5/ }).check();
  await button(page, "Review cancellation").click();
  await expect(care.getByText(/Your offer to/)).toHaveCount(0);
  await button(page, "Go back").click();
  await care.getByRole("checkbox", { name: /Standing floor/ }).check();
  await button(page, "Review cancellation").click();
  await expect(
    care.getByText("Your offer to arif@example.com ends too."),
  ).toBeVisible();
  await fits(page);
});

test("says when it was too late to take an offer back", async ({ page }) => {
  await open(page, "/lab/tickets-sent?late=accepted");
  await button(page, "Take offer back for ticket 3").click();
  const gone = card(page, "Standing floor · Admission 1");
  await expect(
    gone.getByText("It was too late: they have accepted the ticket."),
  ).toBeFocused();
  await expect(gone.getByText("Passed on", { exact: true })).toBeVisible();
  await expect(gone.getByRole("img", { name: /QR/ })).toHaveCount(0);

  await open(page, "/lab/tickets-sent?late=declined");
  await button(page, "Take offer back for ticket 3").click();
  await expect(page.getByText(/They had already said no/)).toBeFocused();
  await expect(button(page, "Send ticket 3")).toBeVisible();
});

test("keeps the offer when taking it back does not work", async ({ page }) => {
  await open(page, "/lab/tickets-sent?answer=offline");
  await button(page, "Take offer back for ticket 3").click();
  await expect(
    page.getByRole("alert").filter({ hasText: "retry" }),
  ).toHaveCount(1);
  await expect(page.getByText("Waiting for arif@example.com")).toBeVisible();
});

test("has other words for somebody who was given the ticket", async ({
  page,
}) => {
  await open(page, "/lab/send-given");
  const dialog = page.getByRole("dialog", { name: "Send ticket" });
  await expect(dialog).toContainText(
    "Refunds go to the person who bought the ticket.",
  );
  await expect(dialog).not.toContainText("because you paid");
});

test("offers nothing that cannot be sent", async ({ page }) => {
  const send = page.getByRole("button", { name: /^Send ticket/ });
  await open(page, "/lab/tickets-started");
  // One line on the two that look valid. The first one says it was used.
  await expect(page.getByText("This session has started.")).toHaveCount(2);
  await expect(page.getByText(/^Checked in/)).toHaveCount(1);
  await expect(send).toHaveCount(0);
  // The stamp says why already.
  await open(page, "/lab/tickets-refund");
  await expect(send).toHaveCount(1);
  await expect(page.getByText("This ticket was canceled.")).toHaveCount(0);
  await open(page, "/lab/tickets-older");
  await expect(page.getByRole("link", { name: /^Download/ })).toHaveCount(3);
  await expect(send).toHaveCount(0);
});

for (const screen of ["tickets-sent-long", "send-long"])
  test(`a very long address and a Bangla title fit on ${screen}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, `/lab/${screen}`);
    const name = /Waiting for nusrat/;
    const place =
      screen === "send-long"
        ? page.getByRole("dialog", { name })
        : card(page, "Standing floor · Admission 1");
    await expect(place.getByText(name)).toBeVisible();
    await fits(page);
    // Nothing is cut off or sticks out inside either.
    expect(
      await place.evaluate((box) => box.scrollWidth <= box.clientWidth),
    ).toBe(true);
    await expect(place.locator("[lang=bn]").first()).toBeVisible();
  });

test("My tickets counts what was passed on apart", async ({ page }) => {
  await open(page, "/lab/my-tickets");
  await expect(
    page.getByText("2 tickets: Main F7 and Main F8. 1 passed on."),
  ).toBeVisible();
  await open(page, "/lab/my-tickets-passed-on");
  const upcoming = page.getByRole("region", { name: "Upcoming" });
  const gone = upcoming.getByRole("listitem");
  await expect(gone).toHaveCount(1);
  await expect(gone).toContainText("Monsoon Static");
  await expect(gone.getByText("Passed on", { exact: true })).toBeVisible();
  await expect(gone.getByText("Canceled")).toHaveCount(0);
  // The next event is the one there are tickets for.
  await expect(
    upcoming.getByRole("heading", { level: 3 }).first(),
  ).not.toHaveText("Monsoon Static");
  await fits(page);
});
