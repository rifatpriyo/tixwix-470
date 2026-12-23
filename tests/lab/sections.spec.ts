import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const seating = (page: Page) => page.getByRole("region", { name: "Seating" });
const calm = (page: Page) => page.emulateMedia({ reducedMotion: "reduce" });

test.describe("booking in a hall with sections", () => {
  test("every row keeps its letter beside it while the map scrolls", async ({
    page,
  }) => {
    await calm(page);
    await open(page, "/lab/event-full");
    const grid = page.getByRole("grid");
    await expect(grid.locator("[data-seat]")).toHaveCount(600);
    await fits(page);
    const apart = await grid.evaluate((map) => {
      const box = map.closest(".seat-frame")!;
      box.scrollLeft = box.scrollWidth;
      return [...map.querySelectorAll('[role="row"]')].map((row) => {
        const middle = (item: Element) => {
          const { top, height } = item.getBoundingClientRect();
          return top + height / 2;
        };
        return Math.abs(
          middle(row.querySelector('[role="rowheader"]')!) -
            middle([...row.querySelectorAll("[data-seat]")].at(-1)!),
        );
      });
    });
    expect(Math.max(...apart)).toBeLessThan(3);
  });

  test("the keyboard goes from section to section", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "There is no keyboard on a phone.");
    await calm(page);
    await open(page, "/lab/event-theatre");
    const parts = page.getByRole("group", { name: "Go to a section" });
    await parts.getByRole("button", { name: /^Balcony \d+ free$/ }).focus();
    await page.keyboard.press("Enter");
    const here = page.locator("[data-seat]:focus");
    await expect(here).toHaveAccessibleName(/^Balcony A\d+, available$/);
    await expect(here).toBeInViewport();
    await page.keyboard.press("PageUp");
    await expect(here).toHaveAccessibleName(/^Stalls A\d+,/);
    await page.keyboard.press("PageDown");
    await expect(here).toHaveAccessibleName(/^Balcony A\d+,/);
    await page.keyboard.press("ArrowUp");
    // Across the gap, to the last row on the floor.
    await expect(here).toHaveAccessibleName(/^Stalls N\d+,/);
  });

  test("accessible seats stand out, are listed, and are found together", async ({
    page,
  }) => {
    await calm(page);
    await open(page, "/lab/event-theatre");
    const toggle = button(page, "Accessible seats");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText(/people reach them without steps, and there is room/),
    ).toBeVisible();
    const list = page.getByRole("list", { name: "Free accessible seats" });
    const [first] = await list.getByRole("button").allTextContents();
    await list.getByRole("button", { name: first }).click();
    const seat = page.getByRole("button", {
      name: `${first}, accessible, available`,
    });
    await expect(seat).toBeFocused();
    await expect(seat).toBeInViewport();
    await button(page, "Find seats").click();
    await expect(
      page.getByRole("grid").locator('[aria-pressed="true"]').first(),
    ).toHaveAccessibleName(/^Stalls A\d+/);
    await expect(
      page.getByRole("grid").getByRole("button", {
        name: /accessible, available/,
        pressed: true,
      }),
    ).not.toHaveCount(0);
  });

  test("a blocked seat is not for sale, and asking for it changes nothing", async ({
    page,
  }) => {
    await calm(page);
    await open(page, "/lab/event-full");
    const blocked = page.getByRole("button", {
      name: "Centre P7, not for sale",
      exact: true,
    });
    await blocked.scrollIntoViewIfNeeded();
    await expect(blocked).toHaveAttribute("aria-disabled", "true");
    await blocked.click({ force: true });
    await expect(blocked).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("Not for sale", { exact: true })).toBeVisible();
  });

  test("a section and a price each lead the 3D view", async ({ page }) => {
    await calm(page);
    await open(page, "/lab/event-theatre");
    await button(page, "Explore 3D seat view").first().click();
    await expect(page.getByLabel("3D overview of the hall")).toBeVisible();
    const sections = page.getByRole("group", { name: "Sections" });
    await sections.getByRole("button", { name: "Balcony BDT 700" }).click();
    await expect(page.getByLabel("3D view of Balcony")).toBeVisible();
    await page.getByText("Set a price or a budget").click();
    await page
      .getByRole("combobox", { name: "Price" })
      .selectOption({ index: 1 });
    await expect(page.getByLabel("3D view of Stalls")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(1);
  });
});

test.describe("the seating editor", () => {
  test("starts from a template and says what is left to do", async ({
    page,
  }) => {
    await open(page, "/lab/editor-draft");
    const hall = seating(page);
    await expect(hall.locator("[data-seat]")).toHaveCount(24);
    await hall.getByRole("button", { name: /^Theatre with balcony/ }).click();
    await expect(hall.getByText("400 seats. The most is 600.")).toBeVisible();
    await expect(hall.locator("[data-seat]")).toHaveCount(400);
    // Nothing is sent before every price has an amount.
    const save = button(page, "Assign seating");
    await expect(save).toBeDisabled();
    await expect(hall.getByText("Set a price for Balcony seat.")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Save it before you submit" }),
    ).toBeVisible();
    await expect(button(page, "Submit for review")).toBeDisabled();
    await hall.getByLabel("Amount 2 (BDT)").fill("250");
    await expect(save).toBeEnabled();
    await save.click();
    await expect(hall.getByText("Seating saved.")).toBeVisible();
    await expect(button(page, "Replace seating")).toBeDisabled();
    await expect(button(page, "Submit for review")).toBeEnabled();
    await fits(page);
  });

  test("says why a saved draft cannot be submitted yet", async ({ page }) => {
    await open(page, "/lab/editor-draft");
    const hall = seating(page);
    await page.getByLabel("City", { exact: true }).fill("Dhaka");
    await hall.getByRole("button", { name: /^Theatre with balcony/ }).click();
    await button(page, "Save draft").click();
    const status = page.getByRole("status");
    await expect(status).toContainText(
      "Draft saved. The hall has unsaved changes.",
    );
    await expect(
      status.getByRole("link", { name: "Save it before you submit" }),
    ).toBeVisible();
    await expect(button(page, "Submit for review")).toBeDisabled();
    await fits(page);
    // Taking the template back leaves nothing in the way.
    await hall.getByRole("button", { name: "Undo" }).click();
    await expect(status).toHaveText(
      "Draft saved. Submit it for review when you are ready.",
    );
    await expect(button(page, "Submit for review")).toBeEnabled();
  });

  test("a template, a section and a price can be taken back", async ({
    page,
  }) => {
    await open(page, "/lab/editor-hall");
    const hall = seating(page);
    const seats = hall.locator("[data-seat]");
    await hall.getByRole("button", { name: /^Small club/ }).click();
    await expect(seats).toHaveCount(78);
    await hall.getByRole("button", { name: "Undo" }).click();
    await expect(seats).toHaveCount(400);

    await hall
      .getByRole("button", { name: /^Balcony Balcony, 6 rows/ })
      .click();
    await button(page, "Remove section").click();
    await expect(seats).toHaveCount(280);
    await hall.getByRole("button", { name: "Undo" }).click();
    await expect(seats).toHaveCount(400);

    await button(page, "Remove Balcony seat").click();
    await expect(
      hall.getByText(/Its seats are Stalls seat now\./),
    ).toBeVisible();
    await expect(hall.getByText(/^400 seats for sale/)).toBeVisible();
    await hall.getByRole("button", { name: "Undo" }).click();
    await expect(hall.getByLabel("Name of price 2")).toHaveValue(
      "Balcony seat",
    );
    // Back where it was, there is nothing to save.
    await expect(button(page, "Submit for review")).toBeEnabled();
  });

  test("a new section can stand beside another or on the balcony", async ({
    page,
  }) => {
    await open(page, "/lab/editor-draft");
    const hall = seating(page);
    await button(page, "Add a section").click();
    const name = hall.getByLabel("Section name");
    await expect(name).toBeFocused();
    await name.fill("Side");
    await hall.getByLabel("Place").selectOption("beside");
    await expect(
      hall.getByRole("rowgroup", { name: "Main, Side" }),
    ).toBeVisible();
    await hall.getByLabel("Level").selectOption("balcony");
    await expect(hall.getByLabel("Place")).toHaveCount(0);
    await expect(hall.getByRole("rowgroup")).toHaveCount(2);
    // A size that no hall has is named, and not drawn.
    await hall.getByRole("spinbutton", { name: "Rows" }).fill("13");
    await expect(
      hall.getByText(/^Side does not fit behind the others: 12 rows/).first(),
    ).toBeVisible();
    await expect(hall.locator("[data-seat]")).toHaveCount(0);
    await expect(button(page, "Assign seating")).toBeDisabled();
    await hall.getByRole("spinbutton", { name: "Rows" }).fill("3");
    await expect(hall.locator("[data-seat]")).not.toHaveCount(0);
  });

  test("aisles follow the length of a row, or are put by hand", async ({
    page,
  }) => {
    await open(page, "/lab/editor-draft");
    const hall = seating(page);
    await hall.getByRole("spinbutton", { name: "Seats per row" }).fill("12");
    await hall.getByRole("spinbutton", { name: "Aisles" }).fill("1");
    const after = hall.getByLabel("Aisles after seats");
    await expect(after).toHaveValue("6");
    await hall.getByRole("spinbutton", { name: "Seats per row" }).fill("20");
    await expect(after).toHaveValue("10");
    await after.fill("5, 15, 40");
    await after.blur();
    await expect(after).toHaveValue("5, 15");
    await expect(hall.getByRole("spinbutton", { name: "Aisles" })).toHaveValue(
      "2",
    );
  });

  test("seats are marked and blocked on the map", async ({ page }) => {
    await open(page, "/lab/editor-hall");
    const hall = seating(page);
    await button(page, "Block seats").click();
    const seat = (state: string) =>
      hall.getByRole("button", { name: `Stalls C7, ${state}`, exact: true });
    await seat("available").click();
    await expect(seat("not for sale")).toBeFocused();
    await expect(hall.getByText("Stalls C7 is not for sale.")).toBeVisible();
    await expect(
      hall.getByText("400 seats, 399 of them for sale, 4 accessible."),
    ).toBeVisible();
    // The same again, by keyboard, sells it again.
    await page.keyboard.press("Enter");
    await expect(seat("available")).toBeFocused();
    await button(page, "Mark accessible").click();
    await seat("available").click();
    await expect(seat("accessible, available")).toBeVisible();
    await expect(hall.getByText("400 seats, 5 accessible.")).toBeVisible();
  });

  test("a seat on the map leads to the view from it", async ({ page }) => {
    await calm(page);
    await open(page, "/lab/editor-hall");
    const hall = seating(page);
    await hall
      .getByRole("button", { name: "Balcony C5, available", exact: true })
      .click();
    await expect(
      hall.getByLabel("Approximate stage view from Balcony C5"),
    ).toBeVisible();
    // The map went away with the seat, so the focus is at the view.
    await expect(
      hall.getByRole("tabpanel", { name: "3D" }).locator(":focus"),
    ).toContainText("Approximate audience view from Balcony C5.");
  });

  test("an unsaved hall survives a reload and can be dropped", async ({
    page,
  }) => {
    await open(page, "/lab/editor-hall");
    const hall = seating(page);
    await hall.getByRole("button", { name: /^Cinema/ }).click();
    await expect(hall.getByText("160 seats. The most is 600.")).toBeVisible();
    await page
      .getByRole("link", { name: "Promo campaigns" })
      .filter({ visible: true })
      .click();
    const question = page.getByRole("alertdialog", {
      name: "Leave without saving?",
    });
    await question.getByRole("button", { name: "Stay and save" }).click();
    page.once("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await expect(
      hall.getByText("We put back a hall that you had not saved."),
    ).toBeVisible();
    await expect(hall.getByText("160 seats. The most is 600.")).toBeVisible();
    await button(page, "Use the saved hall").click();
    await expect(hall.getByText("400 seats. The most is 600.")).toBeVisible();
    await expect(button(page, "Submit for review")).toBeEnabled();
  });

  test("the hall decides the capacity", async ({ page }) => {
    await open(page, "/lab/editor-hall");
    const capacity = page.getByLabel("Capacity", { exact: true });
    await expect(capacity).toHaveValue("280");
    await expect(capacity).toHaveAttribute("readonly", "");
    await open(page, "/lab/editor-draft");
    await expect(capacity).toBeEditable();
  });

  test("a hall with bookings can only be looked at", async ({ page }) => {
    await open(page, "/lab/editor-booked");
    const hall = seating(page);
    await expect(
      hall.getByText(/Somebody has held or booked a seat here\./),
    ).toBeVisible();
    await expect(button(page, "Replace seating")).toHaveCount(0);
    await expect(button(page, "Block seats")).toHaveCount(0);
    await expect(hall.getByLabel("Name of price 2")).toBeDisabled();
    await hall.getByRole("button", { name: /^Stalls Floor, 14 rows/ }).click();
    await expect(hall.getByRole("spinbutton", { name: "Rows" })).toBeDisabled();
  });

  test("what the server refuses is said, and the hall stays", async ({
    page,
  }) => {
    await open(page, "/lab/editor-hall?answer=409");
    const hall = seating(page);
    await hall.getByRole("button", { name: /^Small club/ }).click();
    await button(page, "Replace seating").click();
    await expect(
      hall.getByText("Somebody else changed this first."),
    ).toBeVisible();
    await expect(button(page, "Replace seating")).toBeFocused();
    await expect(hall.locator("[data-seat]")).toHaveCount(78);
  });
});

test("a reviewer sees the hall, its prices and the view from a seat", async ({
  page,
}) => {
  await calm(page);
  await open(page, "/lab/admin-event-hall");
  const hall = page.getByRole("region", { name: "The hall" });
  await expect(hall).toContainText("400 seats, 4 accessible.");
  await expect(
    hall.getByRole("list", { name: "Prices in the hall" }),
  ).toContainText("Balcony seatBDT 700, 120 seats");
  await hall
    .getByRole("button", { name: "Stalls H10, available", exact: true })
    .click();
  await expect(
    hall.getByLabel("Approximate stage view from Stalls H10"),
  ).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Tickets and capacity" }),
  ).not.toContainText("General admission");
  await fits(page);
});
