import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const totals = (page: Page, name: string) =>
  page
    .getByRole("region", { name: /, .* 20\d\d$/ })
    .locator("dl > div")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("dd")
    .first();
const button = (page: Page) =>
  page.getByRole("button", { name: "Show report", exact: true });
const table = (page: Page, name: string) => page.getByRole("table", { name });
/** The number in a cell. On a phone its column name stands before it, in CSS. */
const cells = async (page: Page, name: string, row: number) =>
  (
    await table(page, name)
      .getByRole("row")
      .nth(row)
      .getByRole("cell")
      .allTextContents()
  ).map((text) => text.trim());
/** 1,234.50 as 123450 */
const paisas = (text: string) =>
  Math.round(Number(text.replace(/BDT\s|,/g, "").replace("−", "-")) * 100);

test("the figures, the table and the chart say the same", async ({ page }) => {
  await open(page, "/lab/reports");
  const [sold, net] = await Promise.all([
    totals(page, "Tickets sold").innerText(),
    totals(page, "Net sales")
      .innerText()
      .then((text) => text.replace(/\s/, " ")),
  ]);
  const last = await cells(page, "By event", -1);
  expect(last[0]).toBe(sold);
  expect(paisas(last[3])).toBe(paisas(net));
  // Every event adds to the last line.
  const rows = await table(page, "By event").getByRole("row").count();
  let sum = 0;
  for (let row = 1; row < rows - 1; row++)
    sum += paisas((await cells(page, "By event", row))[3]);
  expect(sum).toBe(paisas(net));

  // A screen reader gets one sentence, and no bar is a stop for the keyboard.
  const chart = page.getByRole("img", { name: /^Net sales for each day/ });
  await expect(chart).toHaveAccessibleName(
    new RegExp(
      `\\. ${net.replace(" ", "\\s")} in all\\. The best day was .+ with BDT\\s`,
    ),
  );
  await expect(chart.locator("a, button, [tabindex]")).toHaveCount(0);

  await page.getByText("Show as table").click();
  const days = table(page, "Net sales and tickets sold for each day");
  await expect(days.getByRole("row")).toHaveCount(32);
  await expect(days.getByRole("row").last()).toContainText("Whole period");
  expect(
    await cells(page, "Net sales and tickets sold for each day", -1),
  ).toEqual([last[0], last[3]]);
  await fits(page);
});

test("the chart shows tickets instead of money, by keyboard too", async ({
  page,
}) => {
  await open(page, "/lab/reports");
  const money = page.getByRole("img", { name: /^Net sales for each day/ });
  const sold = page.getByRole("img", { name: /^Tickets sold for each day/ });
  await expect(money).toBeVisible();
  await expect(sold).toBeHidden();
  await page.getByRole("radio", { name: "Net sales (BDT)" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Tickets sold" })).toBeChecked();
  await expect(sold).toBeVisible();
  await expect(money).toBeHidden();
  // The choice stays when the period changes.
  await page.getByRole("link", { name: "Last 90 days" }).click();
  await expect(
    page.getByRole("img", { name: /^Tickets sold for each week/ }),
  ).toBeVisible();
});

test("a bar says its day and its number under a pointer", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a finger has the table instead");
  await open(page, "/lab/reports");
  const bar = page.locator("[data-chart=net] .chart-bar").first();
  const words = bar.locator("xpath=following-sibling::span[1]");
  await expect(words).toBeHidden();
  await bar.hover();
  await expect(words).toBeVisible();
  await expect(words).toHaveText(/^BDT\s.+20\d\d$/);
});

test("filters change the report and leave the page where it is", async ({
  page,
}) => {
  await open(page, "/lab/reports");
  // A session can only be chosen once its event is.
  await expect(page.getByLabel("Session (Asia/Dhaka)")).toHaveCount(0);
  const title = "Monsoon Static";
  await page.getByLabel("Event", { exact: true }).selectOption(title);
  await page.evaluate(() => window.scrollTo(0, 150));
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: new RegExp(`^${title}, `) }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/lab\/reports\?event=[\w-]+&from=[\d-]+&to=/);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await expect(button(page)).toBeFocused();
});

test("a session is kept with another period, but not with another event", async ({
  page,
}) => {
  await open(page, "/lab/report-event");
  const session = page.getByLabel("Session (Asia/Dhaka)");
  await expect(session.locator("option")).toHaveCount(4);
  await expect(session.locator("option").last()).toHaveText(/\(canceled\)$/);
  await session.selectOption({ index: 1 });
  await button(page).click();
  await expect(page).toHaveURL(/&session=/);
  await expect(
    page.getByRole("region", { name: "Right now" }).getByRole("heading", {
      level: 3,
    }),
  ).toHaveCount(1);
  await page.getByRole("link", { name: "Last 7 days" }).click();
  await expect(page.getByRole("link", { name: "Last 7 days" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page).toHaveURL(/&session=/);
  await page.getByLabel("Event", { exact: true }).selectOption({ index: 2 });
  await expect(session).toHaveCount(0);
  await button(page).click();
  await expect(page).not.toHaveURL(/session=/);
  // The way back to all events keeps the period.
  const period = new URL(page.url()).searchParams;
  await page.getByRole("link", { name: "Report on all events" }).click();
  await expect(page).toHaveURL(
    new RegExp(`reports\\?from=${period.get("from")}&to=${period.get("to")}$`),
  );
});

test("dates that do not work are said beside the field", async ({ page }) => {
  await open(page, "/lab/reports");
  const [first, last] = [
    page.getByLabel("First day"),
    page.getByLabel("Last day"),
  ];
  await first.fill("2026-12-10");
  await last.fill("2026-12-01");
  await button(page).click();
  await expect(last).toBeFocused();
  await expect(last).toHaveAccessibleDescription(
    "The last day must not be before the first.",
  );
  await expect(page).toHaveURL(/\/lab\/reports$/);
  await last.fill("2027-12-11");
  await button(page).click();
  await expect(last).toHaveAccessibleDescription("Choose at most 366 days.");
  await last.fill("2027-12-10");
  await button(page).click();
  await expect(page).toHaveURL(/from=2026-12-10&to=2027-12-10$/);
  await expect(last).not.toHaveAttribute("aria-invalid", "true");
});

test("a wrong address shows the last 30 days and says so", async ({ page }) => {
  await open(page, "/lab/reports?from=2026-12-10&to=2026-12-01");
  await expect(
    page.getByText("The dates in this address do not work"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Last 30 days" }),
  ).toHaveAttribute("aria-current", "true");
});

test("sold, held and left are words and numbers, and a canceled session has none left", async ({
  page,
}) => {
  await open(page, "/lab/report-canceled");
  const sessions = page
    .getByRole("region", { name: "Right now" })
    .getByRole("listitem");
  const words = async (index: number) =>
    (await sessions.nth(index).locator("dl > div").allInnerTexts()).map(
      (text) => text.replace(/\s+/g, " ").trim(),
    );
  await expect(sessions).toHaveCount(3);
  expect(await words(0)).toEqual([
    "Sold 131 (1 waiting for a refund)",
    "Held 6",
    "Left 109",
    "Capacity 246",
    "Came in 104",
  ]);
  await expect(sessions.nth(2)).toContainText("Canceled");
  expect(await words(2)).toEqual([
    "Sold 12 (12 waiting for a refund)",
    "Held 0",
    "Capacity 246",
    "Came in 0",
  ]);
  await expect(
    page.getByText("Right now, 13 tickets wait for a refund. BDT 11,999.50"),
  ).toBeVisible();
});

test("a net below zero has a real minus sign and bars under the line", async ({
  page,
}) => {
  await open(page, "/lab/report-below");
  await expect(totals(page, "Net sales")).toHaveText(/^BDT\s−\d/);
  const chart = page.locator("[data-chart=net]");
  await expect(chart.locator(".chart-bar[data-below]").first()).toBeVisible();
  await expect(chart.getByText(/^−\d/).first()).toBeAttached();
});

test("a year is shown in months, with a large sum in full", async ({
  page,
}) => {
  await open(page, "/lab/report-year");
  await expect(totals(page, "Net sales")).toHaveText("BDT 1,234,567.50");
  await expect(
    page.getByRole("heading", { name: "Month by month" }),
  ).toBeVisible();
  await fits(page);
});

test("the file has the filters that are on the screen", async ({ page }) => {
  await open(page, "/lab/report-event");
  const file = page.getByRole("link", { name: "Download CSV" });
  const from = await page.getByLabel("First day").inputValue();
  const to = await page.getByLabel("Last day").inputValue();
  await expect(file).toHaveAttribute(
    "href",
    new RegExp(
      `^/api/host/reports/export\\?event=[\\w-]+&from=${from}&to=${to}$`,
    ),
  );
  await expect(file).toHaveAttribute("download", "");
});

test("nothing to show has three different reasons", async ({ page }) => {
  for (const [screen, title] of [
    ["report-empty", "Nothing in this period"],
    ["report-none", "You have no published event yet"],
    ["report-missing", "Reports are not ready on this site yet"],
  ]) {
    await open(page, `/lab/${screen}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download CSV" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("img", { name: /for each/ })).toHaveCount(0);
  }
  // An event without sales can still say how full it is.
  await open(page, "/lab/report-empty");
  await expect(page.getByRole("region", { name: "Right now" })).toBeVisible();
});

test("everything works without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
  });
  const page = await context.newPage();
  await page.goto("/lab/reports");
  await page
    .getByLabel("Event", { exact: true })
    .selectOption("Monsoon Static");
  await page.getByLabel("First day").fill("2026-12-01");
  await page.getByLabel("Last day").fill("2026-12-20");
  await button(page).click();
  await expect(
    page.getByRole("heading", {
      name: "Monsoon Static, 1 to 20 December 2026",
    }),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Tickets sold" }).check();
  await expect(
    page.getByRole("img", { name: /^Tickets sold for each day/ }),
  ).toBeVisible();
  await page.getByText("Show as table").click();
  await expect(
    table(page, "Net sales and tickets sold for each day"),
  ).toBeVisible();
  await context.close();
});
