import { expect, test, type Page } from "@playwright/test";
import { fakeCamera } from "../support/camera";
import { fits, open } from "./open";

const answer = (page: Page) => page.locator("[data-tone]");
/** Writes down what the page would play and how it would shake. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    navigator.vibrate = (pattern) => {
      heard.push(`buzz ${[pattern].flat().length}`);
      return true;
    };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      heard.push(`note ${this.frequency.value}`);
      start.call(this, when);
    };
  });
const heard = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { heard: string[] }).heard.splice(0),
  );

test("says where the person sits", async ({ page }) => {
  await open(page, "/lab/check-in");
  const code = page.getByLabel("Ticket code");
  await code.fill("AB-balcony");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(answer(page)).toContainText("Entry accepted.");
  await expect(answer(page)).toContainText("Balcony B7");
  await expect(answer(page)).toContainText("Balcony seat");
  await expect(answer(page)).toHaveCount(0);
  // The list of the last tickets names the seat too.
  await expect(
    page.getByRole("complementary", { name: "This device" }),
  ).toContainText("Balcony B7");
});

test("scans one ticket after another without a tap in between", async ({
  page,
}) => {
  await open(page, "/lab/check-in");
  const camera = await fakeCamera(page);
  await page.getByRole("button", { name: "Scan QR code" }).click();
  const door = page.getByRole("dialog", { name: "Scan tickets" });
  await expect(door.getByText("Hold the QR code within")).toBeVisible();

  await camera.hold("A-first");
  await expect(answer(page)).toHaveAttribute("data-tone", "pass");
  await expect(answer(page)).toContainText("Entry accepted.");
  await expect(answer(page)).toContainText("1 let in on this device");
  // The answer covers the whole screen.
  const box = (await answer(page).boundingBox())!;
  const size = page.viewportSize()!;
  expect([box.x, box.y, box.width, box.height]).toEqual([
    0,
    0,
    size.width,
    size.height,
  ]);
  // It goes by itself, and the ticket still in view is not asked about again.
  await expect(answer(page)).toHaveCount(0);
  await expect(door.getByText("Hold the QR code within")).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(answer(page)).toHaveCount(0);

  await camera.hold("S-second");
  await expect(answer(page)).toHaveAttribute("data-tone", "hold");
  await expect(answer(page)).toContainText("belongs to another session");
  // A tap anywhere moves on sooner.
  await answer(page).click({ position: { x: 40, y: 40 } });
  await expect(answer(page)).toHaveCount(0);

  await camera.hold("X-third");
  await expect(answer(page)).toHaveAttribute("data-tone", "stop");
  await page.keyboard.press("Enter");
  await expect(answer(page)).toHaveCount(0);

  // Shown again after a while out of sight, the first ticket is asked about.
  await camera.hold(null);
  await page.waitForTimeout(2600);
  await camera.hold("A-first");
  await expect(answer(page)).toContainText("already checked in");
  await expect(answer(page)).toContainText("just now");
  await page.keyboard.press("Escape");
  await expect(answer(page)).toHaveCount(0);
  await expect(door.getByText("1 let in on this device")).toBeVisible();

  expect(await camera.running()).toBe(1);
  await page.getByRole("button", { name: "Stop camera" }).click();
  await expect(door).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Scan QR code" }),
  ).toBeFocused();
  expect(await camera.running()).toBe(0);
  const list = page.getByRole("complementary", { name: "This device" });
  await expect(list.getByRole("listitem")).toHaveText([
    /Used before/,
    /Not valid/,
    /Other session/,
    /Let in/,
  ]);
  await fits(page);
});

test("says that a ticket was passed on, and not that it is not valid", async ({
  page,
}) => {
  await open(page, "/lab/check-in");
  const list = page.getByRole("complementary", { name: "This device" });
  const check = async (code: string) => {
    await page.getByLabel("Ticket code").fill(code);
    await page.getByRole("button", { name: "Check in", exact: true }).click();
    await expect(answer(page)).toHaveAttribute("data-tone", "stop");
  };
  await check("T-old");
  await expect(
    answer(page).getByRole("heading", { name: "This ticket was passed on." }),
  ).toBeVisible();
  await expect(answer(page)).toContainText(
    "Its new holder has a new code. This one stopped working.",
  );
  await fits(page);
  await page.keyboard.press("Enter");
  // Without a reason the words are the ones from before.
  await check("X-old");
  await expect(answer(page)).toContainText(
    "This ticket is invalid or canceled.",
  );
  await expect(answer(page)).not.toContainText("passed on");
  await page.keyboard.press("Enter");
  await expect(list.getByRole("listitem")).toHaveText([
    /Not valid/,
    /Passed on/,
  ]);
  await expect(list).toContainText("0let in on this device");
});

test("typing a code is one tap away and works with the keyboard alone", async ({
  page,
}) => {
  await open(page, "/lab/check-in");
  const camera = await fakeCamera(page);
  await page.getByRole("button", { name: "Scan QR code" }).click();
  await page.getByRole("button", { name: "Enter code" }).click();
  const field = page.getByLabel("Ticket code");
  await expect(field).toBeFocused();
  expect(await camera.running()).toBe(0);

  await page.keyboard.type("A-typed");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Ticket result" }),
  ).toBeVisible();
  await expect(answer(page)).toHaveAttribute("data-tone", "pass");
  // Ready for the next code, with the old one selected.
  await expect(field).toBeFocused();
  await page.keyboard.type("X");
  await expect(field).toHaveValue("X");
});

test("says so when no answer came back, and knows the second try", async ({
  page,
}) => {
  await open(page, "/lab/check-in");
  await page.getByLabel("Ticket code").fill("N-lost");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(answer(page)).toHaveAttribute("data-tone", "none");
  await expect(answer(page)).toContainText("was not checked");
  // Nobody knows about this ticket, so it waits for a person.
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeFocused();
  await page.waitForTimeout(2500);
  await answer(page).click({ position: { x: 20, y: 20 } });
  await expect(answer(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(again).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(answer(page)).toContainText("already checked in");
  await expect(answer(page)).toContainText("probably went through");

  // An error is an answer: it says what is wrong, and can be skipped.
  await page.keyboard.press("Enter");
  await page.getByLabel("Ticket code").fill("E-error");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(answer(page)).toContainText("Session unavailable.");
  await page.getByRole("button", { name: "Skip this ticket" }).click();
  await expect(page.getByLabel("Ticket code")).toBeFocused();
});

test("keeps the code entry when the camera is refused", async ({ page }) => {
  await open(page, "/lab/check-in");
  await fakeCamera(page, { denied: true });
  await page.getByRole("button", { name: "Scan QR code" }).click();
  await expect(page.getByText(/camera could not start/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Ticket code")).toBeFocused();
});

test("sounds and shakes differ by answer, and stay off once switched off", async ({
  page,
}) => {
  await listen(page);
  await open(page, "/lab/check-in");
  const check = async (code: string) => {
    await page.getByLabel("Ticket code").fill(code);
    await page.getByRole("button", { name: "Check in", exact: true }).click();
    await expect(answer(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(answer(page)).toHaveCount(0);
    return heard(page);
  };
  await check("A0"); // The first tap wakes the sound up.
  const yes = await check("A1");
  const used = await check("A1");
  const no = await check("X");
  expect(yes).toEqual(["buzz 1", "note 740", "note 1110"]);
  expect(used).toEqual(["buzz 3", "note 520", "note 520"]);
  expect(no).toEqual(["buzz 1", "note 190"]);

  const sound = page.getByRole("switch", { name: "Sound" });
  await sound.click();
  await page.getByRole("switch", { name: "Vibration" }).click();
  await heard(page);
  expect(await check("A2")).toEqual([]);
  // Remembered on this device, like the count.
  await page.reload();
  await expect(sound).not.toBeChecked();
  await expect(
    page.getByRole("complementary", { name: "This device" }),
  ).toContainText("3let in on this device");
});

test("warns about another day and changes event and session together", async ({
  page,
}) => {
  await open(page, "/lab/check-in-other-day");
  const warning = page.getByText(/^You are checking .* Today is/);
  await expect(warning).toBeVisible();
  await page
    .getByLabel("Event", { exact: true })
    .selectOption({ label: "Monsoon Static" });
  await expect(warning).toHaveCount(0);
  await expect(
    page.getByLabel("Session (Asia/Dhaka)").getByRole("option"),
  ).toHaveCount(2);
  await page
    .getByLabel("Event", { exact: true })
    .selectOption({ label: "Untitled event" });
  await expect(page.getByText("no session with a date")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Scan QR code" }),
  ).toBeDisabled();
});
