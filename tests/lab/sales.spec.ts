import { expect, test } from "@playwright/test";
import { fits, open } from "./open";

test("each ticket type says when it is on sale, and only then can be chosen", async ({
  page,
}) => {
  await open(page, "/lab/event-sales");
  const prices = page.getByRole("region", { name: "Tickets", exact: true });
  await expect(prices.getByRole("listitem")).toHaveText([
    /Early bird · BDT 300Sale ended$/,
    /Regular · BDT 500Until .+, 22:00$/,
    /Late entry · BDT 600On sale from .+, 22:00$/,
  ]);
  await expect(prices).toContainText(
    "Up to 4 tickets for each customer, over all showtimes.",
  );
  await expect(page.getByText(/, Hall 2$/)).toBeVisible();
  const booking = page.getByRole("region", { name: "Choose your tickets" });
  await expect(booking.getByText("50 tickets left")).toBeVisible();
  const more = (name: string) =>
    booking.getByRole("spinbutton", { name: `${name} quantity` });
  await expect(more("Early bird")).toBeDisabled();
  await expect(more("Late entry")).toBeDisabled();
  await more("Regular").fill("9");
  await more("Regular").blur();
  await expect(more("Regular")).toHaveValue("4");
  // The waitlist takes the same types.
  await expect(
    booking.getByRole("combobox", { name: "Category" }).getByRole("option"),
  ).toHaveText(["Choose a category", "Regular"]);
  await fits(page);
});

test("says so when every sale has ended", async ({ page }) => {
  await open(page, "/lab/event-sales-over");
  await expect(page.getByText("The ticket sale has ended.")).toBeVisible();
  await expect(page.getByText("This session is sold out.")).toHaveCount(0);
  await expect(page.getByText("From BDT")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Waitlist" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Continue to checkout" }),
  ).toBeDisabled();
});

test("numbered seats that are not on sale stay unchosen, and the limit counts", async ({
  page,
}) => {
  await open(page, "/lab/event-sales-hall");
  await page.getByRole("tab", { name: "Map" }).click();
  await expect(
    page.getByRole("button", { name: /^Balcony .*, available$/ }),
  ).toHaveCount(0);
  const off = page
    .getByRole("button", { name: /^Balcony .*, unavailable$/ })
    .first();
  // It says that it is disabled, so Playwright would wait.
  await off.click({ force: true });
  await expect(off).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText(/^Balcony .* · Sale ended/)).toBeVisible();
  const free = page.getByRole("button", { name: /^Stalls .*, available$/ });
  for (const n of [0, 1, 2]) await free.nth(n).click();
  await free.nth(3).click();
  await expect(
    page.getByText("One customer can have up to 3 tickets for this event."),
  ).toBeVisible();
});

test("a host adds, removes and brings back showtimes and ticket types", async ({
  page,
}) => {
  await open(page, "/lab/editor-lists");
  const group = (name: string | RegExp) =>
    page.getByRole("group", { name, exact: true });
  // One that is canceled stays as it was.
  const canceled = group("Showtime 3, canceled");
  await expect(
    canceled.getByLabel("Starts at (Asia/Dhaka)"),
  ).not.toBeEditable();
  await expect(canceled.getByRole("button")).toHaveCount(0);

  await page.getByRole("button", { name: "Add a showtime" }).click();
  const added = group("Showtime 4").getByLabel("Starts at (Asia/Dhaka)");
  await expect(added).toBeFocused();
  await added.fill("2099-12-24T19:00");
  await expect(
    page.getByRole("button", { name: "End of showtime 4" }),
  ).toBeVisible();
  const second = await group("Showtime 2")
    .getByLabel("Starts at (Asia/Dhaka)")
    .inputValue();
  await page.getByRole("button", { name: "Remove showtime 1" }).click();
  await expect(
    group("Showtime 1").getByLabel("Starts at (Asia/Dhaka)"),
  ).toBeFocused();
  await expect(
    group("Showtime 1").getByLabel("Starts at (Asia/Dhaka)"),
  ).toHaveValue(second);
  // What was typed stays in its own row.
  await expect(
    group("Showtime 3").getByLabel("Starts at (Asia/Dhaka)"),
  ).toHaveValue("2099-12-24T19:00");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    group("Showtime 2").getByLabel("Starts at (Asia/Dhaka)"),
  ).toHaveValue(second);

  // Numbered seats belong to the seating editor. Their sale does not.
  const seats = group("Ticket type 3");
  await expect(seats).toContainText("Seat by the stage, BDT 900, 24 seats");
  await expect(seats.getByLabel("Ticket price (BDT)")).toHaveCount(0);
  await expect(seats.getByRole("button")).toHaveCount(0);
  await seats.getByLabel("Sale starts (Asia/Dhaka)").fill("2099-12-20T10:00");
  await seats.getByLabel("Sale ends (Asia/Dhaka)").fill("2099-12-20T09:00");
  await group("Showtime 4")
    .getByLabel("Ends at (Asia/Dhaka)")
    .fill("2099-12-24T21:00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    seats.getByText("The sale must end after it starts."),
  ).toBeVisible();
  await expect(seats.getByLabel("Sale ends (Asia/Dhaka)")).toBeFocused();
  await seats.getByLabel("Sale ends (Asia/Dhaka)").fill("2099-12-24T09:00");
  await page.getByLabel("Hall (optional)").fill("Taken");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved.");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Hall conflict (Dhaka time). Overlapping another event in the same hall",
  );
  await fits(page);
});

test("rows that are not saved survive a reload", async ({ page }) => {
  await open(page, "/lab/editor-new");
  await page.getByRole("button", { name: "Add a ticket type" }).click();
  const second = page.getByRole("group", { name: "Ticket type 2" });
  await second.getByLabel("Ticket category").fill("Early bird");
  await page.reload();
  await expect(second.getByLabel("Ticket category")).toHaveValue("Early bird");
});
