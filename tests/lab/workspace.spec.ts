import { expect, test } from "@playwright/test";
import { fits, open } from "./open";

test("the menu beside the page, or above it, marks where you are", async ({
  page,
  isMobile,
}) => {
  await open(page, "/lab/admin-payments");
  const menu = page.getByRole("navigation", {
    name: isMobile ? "Administration" : "Workspace",
  });
  const here = menu.getByRole("link", { name: "Payment reconciliation" });
  await expect(here).toHaveAttribute("aria-current", "page");
  // On a phone the strip has scrolled to it.
  await expect(here).toBeInViewport({ ratio: 1 });
  await menu.getByRole("link", { name: "Review applications" }).click();
  await expect(
    page.getByRole("heading", { name: "Review applications" }),
  ).toBeVisible();
});

test("tables stay tables for a screen reader when they become cards", async ({
  page,
}) => {
  await open(page, "/lab/operations");
  const table = page.getByRole("table", { name: "Sessions" });
  await expect(table.getByRole("columnheader")).toHaveText([
    "When (Asia/Dhaka)",
    "State",
    "Unused tickets",
  ]);
  const row = table.getByRole("row").nth(1);
  await expect(row.getByRole("rowheader")).toHaveCount(1);
  await expect(row.getByRole("cell")).toHaveText(["Planned", "38"]);
  await fits(page);
});

test.describe("the event editor", () => {
  test("shows the card and the list of what is missing as you type", async ({
    page,
  }) => {
    await open(page, "/lab/editor-new");
    await expect(
      page.getByRole("button", { name: "Submit for review" }),
    ).toBeDisabled();
    const card = page.getByRole("region", { name: "On the public site" });
    const list = page.getByRole("region", { name: "Before you submit" });
    await expect(card).toContainText("Your event title");
    await page.getByLabel("Event title", { exact: true }).fill("Rain check");
    await expect(card).toContainText("Rain check");
    await page.getByLabel("Ticket price (BDT)", { exact: true }).fill("350");
    await expect(card).toContainText("BDT 350");
    await expect(list.getByRole("button", { name: "Event title" })).toHaveCount(
      0,
    );
    // Each missing thing leads to its field.
    await list.getByRole("button", { name: "City", exact: true }).click();
    await expect(page.getByLabel("City", { exact: true })).toBeFocused();
    await expect(page.getByLabel("City", { exact: true })).toBeInViewport();
  });

  test("puts errors beside the fields and goes to the first", async ({
    page,
  }) => {
    await open(page, "/lab/editor-draft");
    // The bar at the bottom leads to the list of what is missing.
    await page.getByRole("link", { name: /things are still missing/ }).click();
    await expect(
      page.getByRole("heading", { name: "Before you submit" }),
    ).toBeInViewport();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Check the highlighted fields.",
    );
    const wrong = page.locator("#event-form [aria-invalid=true]");
    await expect(wrong.first()).toBeFocused();
    await expect(wrong.first()).toHaveAccessibleDescription(
      /Required before submitting for review\./,
    );

    // A wrong pair of times is caught before anything is sent.
    await page
      .getByLabel("Starts at (Asia/Dhaka)", { exact: true })
      .fill("2027-02-01T20:00");
    const ends = page.getByLabel("Ends at (Asia/Dhaka)", { exact: true });
    await ends.fill("2027-02-01T18:00");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(ends).toBeFocused();
    await expect(ends).toHaveAttribute("aria-invalid", "true");
    await ends.fill("2027-02-01T23:00");
    await expect(ends).toHaveAttribute("aria-invalid", "false");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("status")).toContainText("Draft saved");
    await fits(page);
  });

  test("keeps unsaved changes through a reload and asks before leaving", async ({
    page,
  }) => {
    await open(page, "/lab/editor");
    const title = page.getByLabel("Event title", { exact: true });
    await title.fill("Monsoon Static, late show");
    await expect(
      page.getByText("Unsaved changes. Save them before you submit."),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Promo campaigns" })
      .filter({ visible: true })
      .click();
    const question = page.getByRole("alertdialog", {
      name: "Leave without saving?",
    });
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Stay and save" }).click();
    await expect(question).toBeHidden();
    await expect(title).toHaveValue("Monsoon Static, late show");

    // The browser asks its own question here.
    let asked = false;
    page.once("dialog", (dialog) => {
      asked = dialog.type() === "beforeunload";
      void dialog.accept();
    });
    await page.reload();
    expect(asked).toBe(true);
    await expect(page.getByText("We put back changes")).toBeVisible();
    await expect(title).toHaveValue("Monsoon Static, late show");
    await page.getByRole("button", { name: "Use the saved version" }).click();
    await expect(title).toHaveValue("Monsoon Static");
    await expect(page.getByText("Unsaved changes.")).toHaveCount(0);
  });

  test("says when somebody else was faster, and loses nothing", async ({
    page,
  }) => {
    await open(page, "/lab/editor?answer=409");
    const city = page.getByLabel("City", { exact: true });
    await city.fill("Sylhet");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Somebody else changed this first.",
    );
    await expect(city).toHaveValue("Sylhet");
    await expect(city).toBeEnabled();
  });

  // Halls with sections have their own file, sections.spec.ts. This editor is
  // for a database that cannot store them yet.
  test("draws the hall while its size changes, within the limits", async ({
    page,
  }) => {
    await open(page, "/lab/editor-basic");
    const seating = page.getByRole("region", { name: "Seating" });
    const more = seating.getByRole("button", { name: "One row more" });
    await more.scrollIntoViewIfNeeded();
    const seats = seating.locator("[data-seat]");
    const before = await seats.count();
    const text = seating.getByText(/^\d+ seats?, rows? A/);
    const was = await text.textContent();
    await more.click();
    await expect(text).not.toHaveText(was!);
    await expect.poll(() => seats.count()).toBeGreaterThan(before);
    for (let i = 0; i < 8; i++) if (await more.isEnabled()) await more.click();
    await expect(more).toBeDisabled();
    await expect(text).toContainText("rows A to H");
    await expect(text).toContainText("The most is 8 rows of 12.");
    await seating.getByRole("button", { name: "Assign seating" }).click();
    await expect(seating.getByText("Seating saved.")).toBeVisible();
  });

  test("the draft and its seating can be saved right after each other", async ({
    page,
  }) => {
    await open(page, "/lab/editor-draft");
    const seating = page.getByRole("region", { name: "Seating" });
    const assign = seating.getByRole("button", { name: "Assign seating" });
    const submit = page.getByRole("button", { name: "Submit for review" });
    await page.getByLabel("City", { exact: true }).fill("Dhaka");

    // The page is slow to come back with what was saved.
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(/[?&]_rsc=/, async (route) => {
      await held;
      await route.continue();
    });
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("status")).toContainText("Draft saved");
    await assign.focus();
    await page.keyboard.press("Enter");
    // Submitting now would name a version that no longer exists.
    await expect(submit).toBeDisabled();
    await expect(seating.getByText("Seating saved.")).toHaveCount(0);
    release();
    await expect(seating.getByText("Seating saved.")).toBeVisible();
    await expect(submit).toBeEnabled();
    // The saved hall has nothing left to save, so the button rests.
    await expect(
      seating.getByRole("button", { name: "Replace seating" }),
    ).toBeDisabled();
  });
});

test("shows what a cancellation does before it can be confirmed", async ({
  page,
}) => {
  await open(page, "/lab/operations");
  const effects = page.getByRole("region", {
    name: "What this does to customers",
  });
  await expect(effects).toContainText("50 unused tickets");
  const scope = page.getByLabel("Scope (Asia/Dhaka)");
  await scope.selectOption({ index: 2 });
  await expect(effects).toContainText("12 unused tickets");
  const review = page.getByRole("button", { name: "Review change" });
  await expect(review).toBeDisabled();
  await page
    .getByLabel("Reason shown to affected customers")
    .fill("Monsoon Static: the hall lost its power.");
  await review.click();

  const question = page.getByRole("heading", {
    name: "Cancel for these customers?",
  });
  await expect(question).toBeFocused();
  await expect(page.getByRole("figure")).toContainText(
    "Monsoon Static: the hall lost its power.",
  );
  await expect(scope).toBeDisabled();
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(scope).toBeEnabled();
  await review.click();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(page.getByText(/^Canceled\. Customers can read/)).toBeFocused();
});

test("shows both times before a session is moved", async ({ page }) => {
  await open(page, "/lab/operations");
  await page
    .getByRole("combobox", { name: "Action", exact: true })
    .selectOption("reschedule");
  await page.getByLabel("Scope (Asia/Dhaka)").selectOption({ index: 1 });
  const start = page.getByLabel("New start (Asia/Dhaka)");
  await start.fill("2020-01-01T19:00");
  await expect(page.getByText("Choose a time in the future.")).toBeVisible();
  await start.fill("2027-03-05T20:30");
  await expect(
    page.getByRole("list", { name: "Affected sessions" }),
  ).toContainText("Fri 5 Mar 2027, 20:30 to 23:30");
  // Said before the host confirms: who is asked, and who is not.
  await page
    .getByLabel("Reason shown to affected customers")
    .fill("The hall is closed that week.");
  await page.getByRole("button", { name: "Review change" }).click();
  const effects = page.getByRole("region", { name: "Move these customers?" });
  await expect(effects).toContainText("33 unused tickets are put on hold");
  await expect(effects).toContainText(
    "5 unused tickets that the buyer passed on go along to the new time without a question, with a new code.",
  );
});

test("checks a promo next to its fields and shows what it is worth", async ({
  page,
}) => {
  await open(page, "/lab/promos");
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page.getByLabel("Promo code")).toBeFocused();
  await page.getByLabel("Promo code").fill("RAIN");
  await page.getByLabel("Discount (BDT)").fill("200");
  await expect(page.getByLabel("Discount (BDT)")).toHaveAccessibleDescription(
    /An order of BDT 1,200 becomes BDT 1,000\./,
  );
  await page.getByLabel("Starts (Asia/Dhaka)").fill("2027-01-01T00:00");
  await page.getByLabel("Ends (Asia/Dhaka)").fill("2027-02-01T00:00");
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page.getByText("Saved RAIN.")).toBeVisible();
  // Editing takes you to the form that now holds the campaign.
  await page.getByRole("button", { name: /^Edit MONSOON/ }).click();
  await expect(
    page.getByRole("heading", { name: "Edit MONSOON" }),
  ).toBeFocused();
  await expect(page.getByLabel("Promo code")).toHaveValue("MONSOON");
});

test("keeps the decision in reach and leads to the next event", async ({
  page,
}) => {
  await open(page, "/lab/admin-event");
  const approve = page.getByRole("button", { name: "Approve and publish" });
  await expect(approve).toBeInViewport({ ratio: 1 });
  await page.getByRole("heading", { name: "Tickets and capacity" }).hover();
  await expect(approve).toBeInViewport({ ratio: 1 });

  await page.getByRole("button", { name: "Request changes" }).click();
  const feedback = page.getByLabel("Feedback", { exact: true });
  await expect(feedback).toBeFocused();
  await expect(feedback).toHaveAccessibleDescription(
    /Say what the host has to change\./,
  );
  await approve.click();
  await expect(
    page.getByRole("heading", { name: /^Published\./ }),
  ).toBeFocused();
  await expect(page.getByRole("link", { name: /^Next: / })).toBeInViewport();
});

test("approves an organizer and leads to the next application", async ({
  page,
}) => {
  await open(page, "/lab/admin-application");
  await page.getByRole("button", { name: "Approve application" }).click();
  await expect(
    page.getByRole("heading", { name: /^Approved\./ }),
  ).toBeFocused();
  await expect(page.getByRole("link", { name: /^Next: / })).toBeVisible();
});
