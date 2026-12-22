import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const query = (page: Page) =>
  Object.fromEntries(new URL(page.url()).searchParams);
const status = (page: Page) =>
  page.getByRole("status").filter({ hasText: "event" });
const chip = (page: Page, name: RegExp) =>
  page
    .getByRole("list", { name: "Active filters" })
    .getByRole("link", { name });
async function openFilters(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: /^Filters/ }).click();
}

test("filters live in the address, and chips remove them one at a time", async ({
  page,
  isMobile,
}) => {
  await open(page, "/lab/explore");
  const all = await status(page).textContent();
  await openFilters(page, isMobile);
  // The sheet must not open the phone's keyboard.
  await expect(page.getByLabel("Search by title")).not.toBeFocused();
  await page.getByLabel("Category", { exact: true }).selectOption("movie");
  await page.getByLabel("Highest price (BDT)").fill("400");
  await page.getByLabel("Tickets available").check();
  await page.getByRole("button", { name: "Search events" }).click();
  await expect(page).toHaveURL(/category=movie/);
  // Empty fields stay out of the address.
  expect(query(page)).toEqual({
    category: "movie",
    max: "400",
    available: "1",
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(status(page)).not.toHaveText(all!);
  await chip(page, /category/).click();
  await expect(page).not.toHaveURL(/category=/);
  expect(query(page)).toEqual({ max: "400", available: "1" });
  // The form follows the address, also after Back.
  await page.goBack();
  await expect(chip(page, /category/)).toBeVisible();
  await openFilters(page, isMobile);
  await expect(page.getByLabel("Category", { exact: true })).toHaveValue(
    "movie",
  );
  await expect(page.getByLabel("Tickets available")).toBeChecked();
  await fits(page);
});
test("quick dates switch on and off and keep the other filters", async ({
  page,
}) => {
  await open(page, "/lab/explore?category=concert");
  const week = page
    .getByRole("navigation", { name: "Quick dates" })
    .getByRole("link", { name: "Next 7 days" });
  await week.click();
  await expect(page).toHaveURL(/when=week/);
  expect(query(page)).toMatchObject({ category: "concert", when: "week" });
  await expect(week).toHaveAttribute("aria-current", "true");
  await week.click();
  await expect(page).not.toHaveURL(/when=/);
  expect(query(page).category).toBe("concert");
});
test("prices rise when sorted by price", async ({ page }) => {
  await open(page, "/lab/explore");
  await page
    .getByRole("navigation", { name: "Sort events" })
    .getByRole("link", { name: "Lowest price" })
    .click();
  await expect(page).toHaveURL(/sort=price/);
  await expect(
    page.getByRole("link", { name: "Lowest price" }),
  ).toHaveAttribute("aria-current", "true");
  const prices = (
    await page.getByText(/^(Free|From BDT [\d,]+)$/).allTextContents()
  ).map((text) => Number(text.replace(/\D/g, "")));
  expect(prices.length).toBeGreaterThan(3);
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
});
test("before the search migration the new controls are hidden", async ({
  page,
  isMobile,
}) => {
  await open(page, "/lab/explore-basic");
  await openFilters(page, isMobile);
  await expect(page.getByLabel("Search by title")).toBeVisible();
  await expect(page.getByLabel("Highest price (BDT)")).toHaveCount(0);
  await expect(page.getByLabel("Tickets available")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "This weekend" })).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Sort events" }),
  ).toHaveCount(0);
});
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the form still searches", async ({ page }) => {
    await page.goto("/lab/explore");
    // Only one copy of the form is on the page, on phones too.
    await page.getByLabel("Search by title").fill("Monsoon");
    await page.getByRole("button", { name: "Search events" }).click();
    await expect(page).toHaveURL(/q=Monsoon/);
    await expect(page.getByLabel("Search by title")).toHaveValue("Monsoon");
    await expect(
      page.getByRole("heading", { name: "Monsoon Static" }),
    ).toBeVisible();
    await expect(status(page)).toHaveText(/^1 event\./);
  });
});
