import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const hero = (page: Page) => {
  const group = page.getByRole("group", { name: "Next on stage" });
  const stage = page.getByTestId("stage");
  return {
    title: group.getByRole("heading", { level: 2 }),
    link: group.getByRole("link", { name: /^Get tickets for / }),
    next: group.getByRole("button", { name: "Next event" }),
    previous: group.getByRole("button", { name: "Previous event" }),
    stage,
    posters: stage.locator(".stage-poster"),
  };
};
/** Titles in the order the row holds them. */
const order = (page: Page) =>
  hero(page).posters.evaluateAll((links) =>
    links.map((link) => link.getAttribute("href")!),
  );
const shown = async (page: Page) => {
  const name = await hero(page).link.getAttribute("href");
  return (await order(page)).indexOf(name!);
};
/** The poster in the light is the one the card describes. */
const inFront = (page: Page) =>
  hero(page).posters.evaluateAll((links) => {
    const depth = links.map((link) => Number(getComputedStyle(link).zIndex));
    return depth.indexOf(Math.max(...depth));
  });

test("the stage turns with buttons and arrow keys, and goes round", async ({
  page,
}) => {
  await open(page, "/lab/home");
  const { next, previous, title, link, posters } = hero(page);
  const count = await posters.count();
  expect(count).toBeGreaterThan(2);
  const first = await title.textContent();
  await next.click();
  await expect(title).not.toHaveText(first!);
  expect(await shown(page)).toBe(1);
  await expect(link).toHaveAccessibleName(
    `Get tickets for ${await title.textContent()}`,
  );
  await expect.poll(() => inFront(page)).toBe(1);
  await page.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(first!);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => shown(page)).toBe(count - 1);
  await expect.poll(() => inFront(page)).toBe(count - 1);
  await previous.click();
  expect(await shown(page)).toBe(count - 2);
  // Arrow keys belong to the row only while the focus is in it.
  await page.getByRole("link", { name: "Become a host" }).focus();
  await page.keyboard.press("ArrowRight");
  expect(await shown(page)).toBe(count - 2);
  await fits(page);
});
test("dragging turns the row and does not open an event", async ({ page }) => {
  await open(page, "/lab/home");
  const { stage } = hero(page);
  const box = (await stage.boundingBox())!;
  const y = box.y + box.height * 0.45;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 150, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => shown(page)).toBeGreaterThan(0);
  expect(await inFront(page)).toBe(await shown(page));
  await expect(page).toHaveURL(/\/lab\/home$/);
});
test("a swipe turns the row", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch only.");
  await open(page, "/lab/home");
  const box = (await hero(page).stage.boundingBox())!;
  const y = box.y + box.height * 0.45;
  const touch = await page.context().newCDPSession(page);
  const at = (x: number) => [{ x, y }];
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: at(120),
  });
  for (let x = 140; x <= 300; x += 20)
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(x),
    });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const count = await hero(page).posters.count();
  await expect.poll(() => shown(page)).toBeGreaterThan(count / 2);
});
test("a poster at the side comes to the front; the front one opens", async ({
  page,
}) => {
  await open(page, "/lab/home");
  const { stage, posters, link } = hero(page);
  const box = (await stage.boundingBox())!;
  const side = (await posters.nth(1).boundingBox())!;
  // Aim at the part of the neighbour that the front poster leaves visible.
  await page.mouse.click(
    Math.min(side.x + side.width - 14, box.x + box.width - 6),
    side.y + side.height / 2,
  );
  await expect.poll(() => shown(page)).toBe(1);
  await expect(page).toHaveURL(/\/lab\/home$/);
  await expect(link).toBeVisible();
});
test("with reduced motion the row arrives at once and nothing drifts", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/home");
  const { next, posters } = hero(page);
  const places = () =>
    posters.evaluateAll((links) => links.map((link) => link.style.transform));
  const [before, after] = await next.evaluate((button: HTMLElement) => {
    const now = () =>
      [...document.querySelectorAll<HTMLElement>(".stage-poster")].map(
        (link) => link.style.transform,
      );
    const before = now();
    button.click();
    return [before, now()];
  });
  expect(after).not.toEqual(before);
  await page.waitForTimeout(400);
  expect(await places()).toEqual(after);
  const running = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((animation) => animation.playState === "running").length,
  );
  expect(running).toBe(0);
});
for (const screen of ["home-one", "home-two"])
  test(`${screen} shows one poster and no turning buttons`, async ({
    page,
  }) => {
    await open(page, `/lab/${screen}`);
    const { posters, next, previous, link } = hero(page);
    await expect(posters).toHaveCount(1);
    await expect(next).toHaveCount(0);
    await expect(previous).toHaveCount(0);
    await expect(link).toBeVisible();
    await fits(page);
  });
test("with no events the page says so and still offers hosting", async ({
  page,
}) => {
  await open(page, "/lab/home-empty");
  await expect(
    page.getByRole("heading", { name: "Be part of something live." }),
  ).toBeVisible();
  await expect(page.getByText(/^Nothing is on sale right now/)).toBeVisible();
  await expect(page.getByTestId("stage")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Become a host" })).toBeVisible();
  await open(page, "/lab/home-failed");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Events are temporarily unavailable" }),
  ).toBeVisible();
});
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the first event is complete and dead buttons are left out", async ({
    page,
  }) => {
    await page.goto("/lab/home");
    const { title, link, next } = hero(page);
    await expect(title).toBeVisible();
    await expect(link).toHaveAttribute("href", /^\/events\//);
    await expect(next).toBeHidden();
    await expect(page.getByRole("link", { name: "Concerts" })).not.toHaveCount(
      0,
    );
  });
});
