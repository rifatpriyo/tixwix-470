import { expect, test, type Locator } from "@playwright/test";
import jsqr from "jsqr";
import sharp from "sharp";
import { fits, open } from "./open";

/** Reads a code from a picture of the page, as a phone camera would. */
async function scan(target: Locator) {
  const { data, info } = await sharp(await target.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsqr(new Uint8ClampedArray(data), info.width, info.height)?.data;
}
const codes = [
  "1A2B3C4D5E6F70818293A4B5C6D7E8F9",
  "91F0E2D3C4B5A6978879605142332415",
  "C0D1E2F30415263748596A7B8C9DAEBF",
];

for (const theme of ["dark", "light"])
  test(`every code can be scanned with the lights ${theme === "dark" ? "down" : "up"}`, async ({
    page,
    baseURL,
  }) => {
    await page
      .context()
      .addCookies([{ name: "tixwix-lights", value: theme, url: baseURL! }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "/lab/tickets-valid");
    const images = page.getByRole("img", { name: /^Admission QR for/ });
    await expect(images).toHaveCount(3);
    for (const [index, code] of codes.entries())
      expect(await scan(images.nth(index))).toBe(code);

    await page.getByRole("button", { name: /Main D5/ }).click();
    const door = page.getByRole("dialog", { name: "Main D5" });
    await expect(door).toBeVisible();
    // Bright whatever the theme, and all of the screen.
    expect(
      await door.evaluate((sheet) => {
        const { x, y, width, height } = sheet.getBoundingClientRect();
        return [
          getComputedStyle(sheet).backgroundColor,
          x,
          y,
          width === document.documentElement.clientWidth,
          height === innerHeight,
        ];
      }),
    ).toEqual(["rgb(255, 255, 255)", 0, 0, true, true]);
    expect(await scan(page.getByTestId("door-code"))).toBe(codes[0]);
  });

test("goes through the codes at the door with the keyboard and comes back", async ({
  page,
}) => {
  await open(page, "/lab/tickets-valid");
  await page.getByRole("button", { name: /Main D5/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Main D5" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Main D6" })).toBeVisible();
  await expect(page.getByText("2 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const last = page.getByRole("dialog", {
    name: "Standing floor · Admission 1",
  });
  await expect(last).toBeVisible();
  await expect(last.getByRole("button", { name: "Next" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(last).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Standing floor/ }),
  ).toBeFocused();
  await fits(page);
});

test("gives no code for a ticket that is being refunded or canceled", async ({
  page,
}) => {
  await open(page, "/lab/tickets-refund");
  await expect(
    page.getByRole("img", { name: /^Admission QR for/ }),
  ).toHaveCount(1);
  await expect(page.getByRole("link", { name: /Download/ })).toHaveCount(1);
  await expect(page.getByText("Refund in progress")).toBeVisible();
  await expect(page.getByText("Canceled", { exact: true })).toBeVisible();
  await expect(
    page.getByText("processing · BDT 880 · 1 admission", { exact: true }),
  ).toBeVisible();
  await fits(page);
});

test("says what a refund costs before the button that asks for it", async ({
  page,
}) => {
  await open(page, "/lab/tickets-valid");
  await page.getByRole("checkbox", { name: /Main D5/ }).focus();
  await page.keyboard.press("Space");
  await page.getByRole("checkbox", { name: /Admission 1/ }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("heading", { name: "Cancel 2 tickets?" }),
  ).toBeFocused();
  const care = page.getByRole("region", { name: "Changes and refunds" });
  for (const [name, amount] of [
    ["You paid", "BDT 1,650"],
    ["Not refunded", "−BDT 330"],
    ["You get back", "BDT 1,320"],
  ])
    await expect(
      care.locator("dl > div").filter({ hasText: name }),
    ).toContainText(amount);
  await expect(care.getByText(/stop working at once/)).toBeVisible();

  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Confirm cancellation" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Review cancellation" }),
  ).toBeFocused();
  await expect(page.getByRole("checkbox", { name: /Main D5/ })).toBeChecked();
});

test("asks about a new date before it shows the tickets", async ({ page }) => {
  await open(page, "/lab/tickets-rescheduled");
  const change = await page
    .getByRole("heading", { name: "Session rescheduled" })
    .boundingBox();
  const first = await page
    .getByRole("heading", { name: "Main D5" })
    .boundingBox();
  expect(change!.y).toBeLessThan(first!.y);
  await expect(page.getByText(/new codes, so download them/)).toBeVisible();
  await page.getByRole("button", { name: "Decline and review refund" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Decline the new date and refund 3 tickets?",
    }),
  ).toBeFocused();
  await expect(page.getByText(/give up these tickets for good/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm decline and refund" }),
  ).toBeEnabled();
  await fits(page);
});

test("offers the full amount when the organizer canceled", async ({ page }) => {
  await open(page, "/lab/tickets-canceled");
  await expect(
    page.getByRole("heading", { name: "Session canceled" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /QR/ })).toHaveCount(0);
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: "Review cancellation" }).click();
  await expect(page.getByText(/get back everything you paid/)).toBeVisible();
  await expect(page.getByText("Not refunded")).toHaveCount(0);
  await expect(
    page.getByText("Organizer cancellation · 3 selected · BDT 2,750 refund"),
  ).toBeVisible();
});

test("says which tickets the answer to a new date is about", async ({
  page,
}) => {
  await open(page, "/lab/tickets-rescheduled-sent");
  await expect(
    page.getByText(
      "Your answer is about Main D5 and Standing floor · Admission 1 only. You passed on Main D6, and that ticket has moved to the new date already.",
    ),
  ).toBeVisible();
  await expect(page.getByText("You passed this ticket on.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Main D6/ })).toBeDisabled();
  await expect(
    page.getByRole("checkbox", { name: /Main D6/ }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Decline and review refund" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Decline the new date and refund 2 tickets?",
    }),
  ).toBeFocused();
  await expect(page.getByText(/2 selected · BDT 1,650 refund/)).toBeVisible();
  await fits(page);
  // With every ticket still here, there is nothing to tell apart.
  await open(page, "/lab/tickets-rescheduled");
  await expect(page.getByText(/^Your answer is about/)).toHaveCount(0);
});

test("offers the money for a ticket that was passed on, once it is canceled", async ({
  page,
}) => {
  await open(page, "/lab/tickets-canceled-sent");
  await expect(
    page.getByText(
      "That includes Main D6, which you passed on. You paid, so the money goes back to you.",
    ),
  ).toBeVisible();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: "Review cancellation" }).click();
  await expect(
    page.getByText("Organizer cancellation · 3 selected · BDT 2,750 refund"),
  ).toBeVisible();
  await fits(page);
  await open(page, "/lab/tickets-canceled");
  await expect(page.getByText(/which you passed on/)).toHaveCount(0);
});

test("says why a ticket that came back is on hold", async ({ page }) => {
  await open(page, "/lab/tickets-came-back");
  const card = page.getByRole("listitem", { name: "Main D6", exact: true });
  await expect(card).toContainText("On hold");
  await expect(card).toContainText(
    "You said no to the new date, and that counts for this ticket too.",
  );
  await expect(card).not.toContainText("Accept the new one");
  await expect(card.getByRole("img")).toHaveCount(0);
  await card.getByRole("link", { name: "Get your money back" }).click();
  await expect(
    page.getByRole("heading", { name: "Changes and refunds" }),
  ).toBeInViewport();
  await page.getByRole("checkbox", { name: /Main D6/ }).check();
  await page.getByRole("button", { name: "Review cancellation" }).click();
  await expect(page.getByText(/1 selected · BDT 1,100 refund/)).toBeVisible();
  await fits(page);
});

test("tells somebody who was given tickets that the session is off", async ({
  page,
}) => {
  await open(page, "/lab/tickets-given-canceled");
  const notice = page.locator("[data-slot=notice]");
  await expect(
    notice.getByRole("heading", { name: "Session canceled" }),
  ).toBeVisible();
  await expect(notice).toContainText(
    "your tickets do not let anyone in. The person who bought them gets the money back.",
  );
  await expect(page.getByRole("img", { name: /QR/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(/BDT|price/i);
  await fits(page);
});

test("lists the next event first and keeps the past apart", async ({
  page,
}) => {
  await open(page, "/lab/my-tickets");
  const upcoming = page.getByRole("region", { name: "Upcoming" });
  const headings = upcoming.getByRole("heading", { level: 3 });
  await expect(headings.first()).toHaveText("Monsoon Static");
  const [next, later] = await Promise.all([
    headings.nth(0).evaluate((h) => parseFloat(getComputedStyle(h).fontSize)),
    headings.nth(1).evaluate((h) => parseFloat(getComputedStyle(h).fontSize)),
  ]);
  expect(next).toBeGreaterThan(later * 1.3);
  await expect(upcoming.getByText("In 2 days")).toBeVisible();
  await expect(upcoming.getByText("Canceled")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Past" }).getByRole("listitem"),
  ).toHaveCount(3);
  await fits(page);
});

test("says what an answer to a waitlist offer means", async ({ page }) => {
  await open(page, "/lab/waitlist");
  const offer = page.getByRole("article").filter({ hasText: "Status offered" });
  await expect(offer.getByText(/Accept and pay before .+Dhaka/)).toBeVisible();
  await expect(offer.getByText(/Declining gives up your place/)).toBeVisible();
  await expect(offer.getByRole("button")).toHaveText([
    "Accept offer",
    "Decline offer",
  ]);
  await expect(
    page.getByRole("button", { name: "Leave waitlist" }),
  ).toHaveCount(1);
  await fits(page);
});
