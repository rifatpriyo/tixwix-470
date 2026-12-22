import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const seat = (page: Page, name: string, free = true) =>
  page.getByRole("button", {
    name: `${name}, ${free ? "available" : "unavailable"}`,
    exact: true,
  });
const buy = (page: Page) =>
  page.getByRole("button", { name: "Continue to checkout" });
/** Keeps every request for tickets that the page sends from here on. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const own = window as unknown as { asked: string[] };
    own.asked = [];
    const send = window.fetch;
    window.fetch = (input, init) => {
      if (String(input) === "/api/reservations")
        own.asked.push(String(init?.body));
      return send(input, init);
    };
  });
async function requests(page: Page, count: number) {
  const read = () =>
    page.evaluate(() => (window as unknown as { asked: string[] }).asked);
  await expect.poll(async () => (await read()).length).toBe(count);
  return (await read()).map((body) => JSON.parse(body));
}

test("the keyboard alone finds, chooses and asks for seats", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Phones have their own test below.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/event?reserve=401");
  await listen(page);
  await seat(page, "A2").waitFor();
  // One Tab stop for the whole map, reached from the button before it.
  await page.getByRole("button", { name: "Explore 3D seat view" }).focus();
  await page.keyboard.press("Tab");
  await expect(seat(page, "A2")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(seat(page, "B2")).toBeFocused();
  await page.keyboard.press("End");
  await expect(seat(page, "B12")).toBeFocused();
  await page.keyboard.press("Home");
  // A taken seat takes the focus, but cannot be chosen.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(seat(page, "B3", false)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(seat(page, "B3", false)).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  for (const name of ["B4", "B5"])
    await expect(seat(page, name)).toHaveAttribute("aria-pressed", "true");
  const panel = page.getByRole("complementary", { name: "Your tickets" });
  await expect(
    panel.getByRole("list", { name: "Chosen seats" }).getByRole("listitem"),
  ).toHaveText(["B4", "B5"]);
  await expect(panel.getByRole("status")).toContainText(["2 tickets"]);
  await expect(panel.getByText("BDT 2,400").last()).toBeVisible();
  // The next Tab leaves the map.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("grid").locator(":focus")).toHaveCount(0);
  await buy(page).focus();
  await page.keyboard.press("Enter");
  const link = page.getByRole("link", { name: "Sign in to reserve tickets" });
  await expect(link).toBeVisible();
  const sent = await requests(page, 1);
  expect(sent[0].seat_ids).toHaveLength(2);
  const next = new URL((await link.getAttribute("href"))!, page.url());
  expect(next.pathname).toBe("/login");
  expect(next.searchParams.get("next")).toBe(
    `/events/lab-0?session=${sent[0].session_id}#tickets`,
  );
});
test("a choice survives leaving the page, and asks again with the same key", async ({
  page,
}) => {
  await open(page, "/lab/event?reserve=offline");
  await listen(page);
  await seat(page, "B4").click();
  await buy(page).click();
  await expect(page.getByText(/^Connection lost\./)).toBeVisible();
  await buy(page).click();
  const [first, second] = await requests(page, 2);
  expect(second).toEqual(first);
  await page.goto("/lab/explore");
  await open(page, "/lab/event?reserve=offline");
  await listen(page);
  await expect(seat(page, "B4")).toHaveAttribute("aria-pressed", "true");
  await buy(page).click();
  expect(await requests(page, 1)).toEqual([first]);
  // Another choice is another request.
  await seat(page, "B5").click();
  await buy(page).click();
  const [, other] = await requests(page, 2);
  expect(other.idempotency_key).not.toBe(first.idempotency_key);
  expect(other.seat_ids).toHaveLength(2);
});
test("a seat that somebody else takes is named, removed and replaced", async ({
  page,
}) => {
  await open(page, "/lab/event-seat-lost");
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "Someone else took D10, so we removed it." });
  await page.evaluate(() => (location.hash = "tickets"));
  await expect(alert).toBeInViewport();
  await expect(alert).toContainText("C10 is the nearest free seat.");
  await expect(seat(page, "D9")).toHaveAttribute("aria-pressed", "true");
  await expect(seat(page, "D10", false)).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByRole("button", { name: "Take C10 instead" }).click();
  for (const name of ["D9", "C10"])
    await expect(seat(page, name)).toHaveAttribute("aria-pressed", "true");
  await expect(alert).toHaveCount(0);
});
test("losing a seat at the last moment is explained the same way", async ({
  page,
}) => {
  await open(page, "/lab/event?reserve=409");
  await seat(page, "D9").click();
  await seat(page, "D10").click();
  await buy(page).click();
  await expect(
    page.getByText("Someone else took D9, so we removed it."),
  ).toBeInViewport();
  await expect(page.getByText("Inventory changed")).toHaveCount(0);
  await expect(seat(page, "D10")).toHaveAttribute("aria-pressed", "true");
});
test("seats reserved by this visitor stay chosen", async ({ page }) => {
  // The answer to this request got lost, so nobody knows yet whose they are.
  await open(page, "/lab/event?reserve=offline");
  await seat(page, "D9").click();
  await buy(page).click();
  await expect(page.getByText(/^Connection lost\./)).toBeVisible();
  // The lab lets D9 go to "somebody" from here on.
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("lab:take", { detail: ["D9"] })),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(seat(page, "D9", false)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/^D9 is reserved now\./)).toBeVisible();
  await expect(buy(page)).toBeEnabled();
});
test("the best seats are found, or the page says why not", async ({ page }) => {
  await open(page, "/lab/event");
  const count = page.getByLabel("Number of seats");
  await count.fill("3");
  await page.getByRole("button", { name: "Find seats" }).click();
  await expect(
    page.getByText(/ are the best free seats together\. We chose them/),
  ).toBeVisible();
  await expect(
    page.getByRole("grid").locator('[aria-pressed="true"]'),
  ).toHaveCount(3);
  await count.fill("6");
  await page.getByRole("button", { name: "Find seats" }).click();
  await expect(
    page.getByText(/^No 6 free seats are next to each other\./),
  ).toBeVisible();
  await page.getByRole("button", { name: "Find 4 together instead" }).click();
  await expect(
    page.getByRole("grid").locator('[aria-pressed="true"]'),
  ).toHaveCount(4);
  await page.getByText("Set a budget").click();
  await page.getByLabel(/^Most to spend/).fill("2500");
  await page.getByRole("button", { name: "Find seats" }).click();
  await expect(
    page.getByText("4 seats together cost at least BDT 4,800."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Find 2 together instead" }),
  ).toBeVisible();
});
test("the map comes first when the visitor wants less motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/event");
  await expect(page.getByRole("tab", { name: "Map" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "/lab/event-small");
  await expect(page.getByRole("tab", { name: "Hall" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
});
test("a chosen seat shows its view, and the map closes the hall", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/event-small");
  await seat(page, "B2").click();
  if (isMobile)
    await page.getByRole("button", { name: /Show what you chose/ }).click();
  await page.getByRole("button", { name: "See the view from B2" }).click();
  await expect(
    page.getByLabel("Approximate stage view from B2"),
  ).toBeInViewport();
  await page.getByRole("tab", { name: "Map" }).click();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(seat(page, "B2")).toHaveAttribute("aria-pressed", "true");
});
test("on a phone the total and the next step never leave the screen", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Wide screens have a side panel.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/event?reserve=401");
  await seat(page, "D9").tap();
  await seat(page, "D10").tap();
  await expect(buy(page)).toBeInViewport({ ratio: 1 });
  await page.getByLabel("Standing floor quantity").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "One Standing floor more" }).tap();
  const summary = page.getByRole("button", { name: /Show what you chose/ });
  await expect(summary).toContainText("BDT 3,000");
  await expect(summary).toContainText("3 tickets");
  await expect(buy(page)).toBeInViewport({ ratio: 1 });
  await summary.tap();
  const sheet = page.getByRole("dialog", { name: "Your tickets" });
  await sheet.getByRole("button", { name: "Remove D10" }).tap();
  await expect(
    sheet.getByRole("list", { name: "Chosen seats" }).getByRole("listitem"),
  ).toHaveCount(1);
  await expect(sheet).toContainText("BDT 1,800");
  await page.keyboard.press("Escape");
  await expect(summary).toBeFocused();
  await expect(seat(page, "D10")).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Larger seats" }).tap();
  const box = (await seat(page, "D9").boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await fits(page);
  await buy(page).tap();
  await expect(
    page.getByRole("link", { name: "Sign in to reserve tickets" }),
  ).toBeInViewport({ ratio: 1 });
});
test("events without numbered seats have a quantity picker and no hall", async ({
  page,
}) => {
  await open(page, "/lab/event-general");
  const stand = page.getByLabel("Stand quantity");
  await stand.fill("3");
  await page.getByRole("button", { name: "One Pitch side more" }).click();
  await expect(page.getByText("4 tickets")).toBeVisible();
  await expect(page.getByText("BDT 1,100").first()).toBeVisible();
  await expect(page.getByRole("grid")).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  // Twenty tickets fit in one booking, whatever is typed.
  await stand.fill("99");
  await expect(stand).toHaveValue("19");
  await expect(
    page.getByRole("button", { name: "One Pitch side more" }),
  ).toBeDisabled();
  await fits(page);
});
test("a sold-out session says so and offers the waitlist", async ({ page }) => {
  await open(page, "/lab/event-sold-out");
  await expect(page.getByText("This session is sold out.")).toBeVisible();
  await expect(buy(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Find seats" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Waitlist" })).toBeVisible();
});
