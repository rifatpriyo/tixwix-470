import { expect, test, type Page } from "@playwright/test";
import { PerspectiveCamera, Vector3 } from "three";
import { labSections } from "@/app/lab/fixtures";
import { presetPose, sectionPose, type Pose } from "@/lib/hall/camera";
import { measure } from "@/lib/hall/dims";
import type { Hall } from "@/lib/hall/engine";
import { layoutHall } from "@/lib/hall/layout";
import { open } from "./open";

type Stand = { hall: Hall };
const settled = (page: Page) =>
  page.waitForFunction(() => {
    const { hall } = window as unknown as Stand;
    return hall && !hall.stats().busy;
  });
const { seats, sections } = labSections("stands");
const layout = layoutHall(seats, "sports", sections);
const dims = measure(layout, "sports");
const called = ({ section, label }: { section: string; label: string }) =>
  `${section} ${label}`;
/** Clicks where a seat is in the picture that `pose` gives. */
async function click(page: Page, name: string, pose: (aspect: number) => Pose) {
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const { eye, at, fov } = pose(box.width / box.height);
  const camera = new PerspectiveCamera(fov, box.width / box.height, 0.1, 2000);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(at.x, at.y, at.z);
  camera.updateMatrixWorld();
  const spot = layout.spots[seats.findIndex((seat) => called(seat) === name)];
  const { x, y } = new Vector3(spot.x, spot.y + 0.75, spot.z).project(camera);
  await page.mouse.click(
    box.x + ((x + 1) / 2) * box.width,
    box.y + ((1 - y) / 2) * box.height,
  );
}
const overview = (aspect: number) =>
  presetPose("overview", dims, layout, aspect);
const at = (name: string) => (aspect: number) =>
  sectionPose(
    layout.zones.find((zone) => zone.name === name)!,
    dims,
    layout,
    aspect,
  );

test("a click on a stand goes there, and one on a seat chooses it on the map too", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/event-stadium");
  await page.getByRole("button", { name: "Explore 3D seat view" }).click();
  await expect(page.getByLabel("3D overview of the stadium")).toBeInViewport();
  await expect(page.locator("canvas")).toBeVisible();
  await click(page, "West A F8", overview);
  await expect(page.getByLabel("3D view of West A")).toBeVisible();
  await click(page, "West A F8", at("West A"));
  await expect(
    page.getByRole("button", { name: "West A F8, available" }),
  ).toHaveAttribute("aria-pressed", "true");
  const card = page.getByRole("region", { name: "Selected seat" });
  await expect(card).toContainText("Row F, seat 8");
  await expect(card).toContainText(/About \d+ m from the pitch/);
  await expect(card.getByAltText("View from West A F8")).toBeVisible();
  // Down in the seat, and back to where the visitor was.
  await card.getByRole("button", { name: "Sit here" }).click();
  await expect(
    page.getByLabel("Approximate stage view from West A F8"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to the hall" }).click();
  await expect(page.getByLabel("3D view of West A")).toBeVisible();
});

test("a seat that is taken cannot be chosen in the stadium", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/event-stadium");
  const name = called(
    seats.find(
      (seat) =>
        seat.section === "East A" && seat.row_index === 5 && !seat.available,
    )!,
  );
  await page.getByRole("button", { name: "Explore 3D seat view" }).click();
  await page.getByRole("button", { name: /^East A BDT/ }).click();
  await expect(page.getByLabel("3D view of East A")).toBeVisible();
  await click(page, name, at("East A"));
  const card = page.getByRole("region", { name: "Selected seat" });
  await expect(card).toContainText("Taken");
  await expect(card.getByRole("button", { name: "Choose" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `${name}, unavailable` }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("with reduced motion the stadium draws nothing while nothing changes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/hall-sports?size=small");
  const drawn = () =>
    page.evaluate(() => (window as unknown as Stand).hall.stats().frames);
  await settled(page);
  await page.waitForLoadState("networkidle");
  // At this level the players move for everybody else.
  await page.evaluate(() => {
    (window as unknown as Stand).hall.hold("medium");
  });
  await settled(page);
  await page.waitForTimeout(500);
  const before = await drawn();
  await page.waitForTimeout(700);
  expect(await drawn()).toBe(before);
});
