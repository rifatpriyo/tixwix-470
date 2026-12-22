import { expect, test, type Page } from "@playwright/test";
import type { Hall } from "@/lib/hall/engine";
import { fits, open } from "./open";

// The test browser draws in software, so these check behaviour, not looks. One
// hall at a time keeps that quick enough.
test.describe.configure({ mode: "default" });
type Stand = { hall: Hall };
const settled = (page: Page) =>
  page.waitForFunction(() => {
    const { hall } = window as unknown as Stand;
    return hall && !hall.stats().busy;
  });
/** Where a seat is on the page. */
async function seat(page: Page, name: string) {
  await settled(page);
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const { x, y } = await page.evaluate((name) => {
    const { hall } = window as unknown as Stand;
    return hall.where(hall.idOf(name)!);
  }, name);
  return [box.x + x, box.y + y] as const;
}
const top = "/lab/hall-auditorium?size=small&view=top";

test("the hall opens without a seat and follows the map from a seat", async ({
  page,
}) => {
  await open(page, "/lab/event");
  const button = page.getByRole("button", { name: "Explore 3D seat view" });
  await button.click();
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect(page.getByLabel("3D overview of the hall")).toBeInViewport();
  await expect(button).toHaveCount(0);
  await expect(page.getByRole("button", { name: "My seat" })).toBeDisabled();
  // Looking at the room, the map only points a seat out.
  await page.getByRole("button", { name: "A2, available" }).focus();
  await expect(page.getByLabel("3D overview of the hall")).toBeVisible();
  await page.getByRole("button", { name: "My seat" }).click();
  await expect(page.getByLabel("Approximate stage view from A2")).toBeVisible();
  await page.getByRole("button", { name: "D1, available" }).focus();
  await expect(page.getByLabel("Approximate stage view from D1")).toBeVisible();
  await expect(
    page.getByText(/^Approximate audience view from Main D1\./),
  ).toBeVisible();
  await expect(page.getByText(/^About \d+ m from the stage, /)).toBeVisible();
  // The hall and the map choose the same seats.
  await page.getByRole("button", { name: "Choose D1" }).click();
  await expect(
    page.getByRole("button", { name: "D1, available" }),
  ).toHaveAttribute("aria-pressed", "true");
  // On a wide screen the panel has a button of this name too.
  await page
    .getByRole("tabpanel", { name: "Hall" })
    .getByRole("button", { name: "Remove D1" })
    .click();
  await expect(
    page.getByRole("button", { name: "D1, available" }),
  ).toHaveAttribute("aria-pressed", "false");
  await fits(page);
});
test("a click picks a seat and a double click only shows its view", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, top);
  const mine = page.getByRole("button", { name: /^(Choose|Remove) C2$/ });
  const [x, y] = await seat(page, "C2");
  await page.mouse.click(x, y);
  await expect(page.getByLabel("3D view of the hall from above")).toBeVisible();
  await page.getByRole("button", { name: "My seat" }).click();
  await expect(mine).toHaveText("Remove C2");
  await page.getByRole("button", { name: "Top view" }).click();
  await settled(page);
  await page.mouse.dblclick(x, y);
  await expect(page.getByLabel("Approximate stage view from C2")).toBeVisible();
  await expect(mine).toHaveText("Remove C2");
});
test("pointing at a seat tells the same as its colour", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Touch screens have no pointer to hover with.");
  await open(page, top);
  await page.mouse.move(...(await seat(page, "C2")));
  const tip = page.getByText("Row C, seat 2").locator("..");
  await expect(tip).toContainText("Front · BDT 1,200");
  await expect(tip).toContainText("Available");
  await page.mouse.move(...(await seat(page, "A1")));
  await expect(page.getByText("Row A, seat 1").locator("..")).toContainText(
    "Taken",
  );
  await page.mouse.move(2, 2);
  await expect(page.getByText(/^Row [A-Z], seat/)).toHaveCount(0);
});
test("any input ends the tour", async ({ page }) => {
  // The tour draws all the time, which software does slowly. Fewer pixels help.
  await page.setViewportSize({ width: 390, height: 560 });
  await open(page, "/lab/hall-auditorium?size=small");
  const start = page.getByRole("button", { name: "Take a tour" });
  await start.click();
  await expect(page.getByLabel("3D tour of the hall")).toBeVisible();
  await page.locator("canvas").click({ position: { x: 20, y: 20 } });
  await expect(page.getByLabel("3D overview of the hall")).toBeVisible();
  await start.click();
  await page.locator("canvas").press("ArrowLeft");
  await expect(page.getByLabel("3D overview of the hall")).toBeVisible();
  await start.click();
  await page.getByRole("button", { name: "Stop the tour" }).click();
  await expect(start).toBeVisible();
});
test("two seats can be compared in one canvas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/hall-concert?view=seat");
  await page.getByRole("button", { name: "Compare with another seat" }).click();
  await page.getByRole("button", { name: "Top view" }).click();
  await expect(
    page.getByText("Click a seat twice to compare it"),
  ).toBeVisible();
  const [x, y] = await seat(page, "C3");
  await page.mouse.dblclick(x, y);
  await expect(page.getByLabel("Approximate stage view from C3")).toBeVisible();
  await expect(
    page.getByText(/^C3 costs BDT [\d,]+ (more|less) than .+ closer\.$/),
  ).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(1);
  await fits(page);
  await page.getByRole("button", { name: "Stop comparing" }).click();
  await expect(page.getByText(/^C3 costs/)).toHaveCount(0);
});
test("reduced motion cuts between views and has no tour", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/hall-comedy?size=small");
  await settled(page);
  await expect(page.getByRole("button", { name: "Take a tour" })).toHaveCount(
    0,
  );
  const moves = await page.evaluate(async () => {
    const { hall } = window as unknown as Stand;
    const seen = new Set<string>();
    hall.show({ kind: "stage" });
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      seen.add(hall.eye().join());
    }
    return seen.size;
  });
  expect(moves).toBe(1);
});
test("nothing is drawn while nothing changes", async ({ page }) => {
  await open(page, "/lab/hall-sports?size=small");
  await settled(page);
  const drawn = () =>
    page.evaluate(() => (window as unknown as Stand).hall.stats().frames);
  // The poster may still arrive and be drawn once.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  const before = await drawn();
  await page.waitForTimeout(700);
  expect(await drawn()).toBe(before);
  await page.getByRole("button", { name: "Dim the room" }).click();
  await expect.poll(drawn).toBeGreaterThan(before);
});
test("the page scrolls past the hall", async ({ page, isMobile }) => {
  await open(page, "/lab/hall-cinema?size=small");
  await settled(page);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveCSS("touch-action", "pan-y");
  test.skip(isMobile, "The rest of this test turns a mouse wheel.");
  await page.setViewportSize({ width: 1200, height: 500 });
  await canvas.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
});
test("losing the graphics context leaves the map", async ({ page }) => {
  await open(page, "/lab/event");
  await page.getByRole("button", { name: "A2, available" }).click();
  await page.getByRole("button", { name: "Explore 3D seat view" }).click();
  await page.getByLabel("Approximate stage view from A2").waitFor();
  await page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    canvas
      .getContext("webgl2")!
      .getExtension("WEBGL_lose_context")!
      .loseContext();
  });
  await expect(
    page.getByText(/^3D is unavailable on this device\./),
  ).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "D1, available" }).click();
  await expect(
    page.getByText(/^Approximate audience view from Main D1\./),
  ).toBeVisible();
  for (const name of ["A2, available", "D1, available"])
    await expect(page.getByRole("button", { name })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
});
