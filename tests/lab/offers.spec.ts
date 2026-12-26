import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const mine = (page: Page) => page.getByRole("link", { name: "Show my ticket" });
const main = (page: Page) => page.getByRole("main");

/** What each side reads, and whether the ticket is theirs to show. */
const told: [screen: string, title: string, text: string, has: boolean][] = [
  ["offer-accepted", "The ticket is yours", "only you can see", true],
  ["offer-gone", "You accepted this ticket", "you passed it on", false],
  ["offer-declined", "You said no to this ticket", "ask Nusrat Jahan", false],
  ["offer-canceled", "Nusrat Jahan took the offer back", "cannot", false],
  ["offer-expired", "This offer ran out", "to offer it to you again", false],
  [
    "offer-closed",
    "This ticket can no longer change hands",
    "It was used or refunded, or its session changed.",
    false,
  ],
  [
    "offer-sent-accepted",
    "Your ticket was accepted",
    "arif@example.com has it now, and your old code no longer works.",
    false,
  ],
  ["offer-sent-gone", "Your ticket was accepted", "come back to you", true],
  ["offer-sent-declined", "They said no", "still yours", true],
  ["offer-sent-canceled", "You took the offer back", "still yours", true],
  ["offer-sent-expired", "Nobody accepted it in time", "still yours", true],
  [
    "offer-sent-closed",
    "This ticket can no longer change hands",
    "It was used or refunded, or its session changed.",
    true,
  ],
];
test("says how each offer stands, to both people", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [screen, heading, text, has] of told)
    await test.step(screen, async () => {
      await open(page, `/lab/${screen}`);
      await expect(title(page)).toHaveText(heading);
      await expect(main(page)).toContainText(text);
      await expect(main(page)).toContainText("Main D5");
      await expect(mine(page)).toHaveCount(has ? 1 : 0);
      // Nothing is left to answer, and nothing celebrates what is over.
      await expect(main(page).getByRole("button")).toHaveCount(0);
      await expect(page.locator(".ticket-out")).toHaveCount(0);
      await expect(main(page)).not.toContainText(/transfer/i);
      await fits(page);
    });
});

test("accepts with the keyboard, and the ticket slides into place", async ({
  page,
}) => {
  await open(page, "/lab/offer-pending");
  await expect(title(page)).toHaveText(
    "Nusrat Jahan wants to give you a ticket",
  );
  for (const text of [
    "Main D5",
    "You can accept it until",
    "a new code that only you can see",
    "Refunds go to the person who bought the ticket.",
  ])
    await expect(main(page)).toContainText(text);
  await button(page, "Accept ticket").focus();
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("The ticket is yours");
  await expect(title(page)).toBeFocused();
  expect(
    await page
      .locator(".ticket-out")
      .evaluate((ticket) => getComputedStyle(ticket).animationName),
  ).toBe("ticket-out");
  await expect(main(page).getByRole("button")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(mine(page)).toBeFocused();
  await expect(mine(page)).toHaveAttribute("href", /^\/tickets\/1ab/);
});

test("is simply there with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/lab/offer-pending");
  await button(page, "Accept ticket").click();
  await expect(title(page)).toBeFocused();
  // As long as a frame, so nobody sees it move.
  expect(
    await page
      .locator(".ticket-out")
      .evaluate((ticket) =>
        [
          getComputedStyle(ticket).animationDuration,
          getComputedStyle(ticket).animationDelay,
        ].map(parseFloat),
      ),
  ).toEqual([expect.closeTo(0, 3), 0]);
});

test("declines, by touch", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await open(page, "/lab/offer-pending");
  for (const name of ["Accept ticket", "Decline"])
    expect(
      (await button(page, name).boundingBox())!.height,
    ).toBeGreaterThanOrEqual(44);
  await button(page, "Decline").tap();
  await expect(title(page)).toHaveText("You said no to this ticket");
  await expect(title(page)).toBeFocused();
  await expect(page.locator(".ticket-out")).toHaveCount(0);
  await fits(page);
  await context.close();
});

test("says that an answer came too late, without a celebration", async ({
  page,
}) => {
  const late = page.getByText("Your answer came too late.");
  for (const [state, heading] of [
    ["canceled", "Nusrat Jahan took the offer back"],
    ["expired", "This offer ran out"],
    ["closed", "This ticket can no longer change hands"],
  ]) {
    await open(page, `/lab/offer-pending?late=${state}`);
    await button(page, "Accept ticket").click();
    await expect(title(page)).toHaveText(heading);
    await expect(title(page)).toBeFocused();
    await expect(late).toBeVisible();
    await expect(page.locator(".ticket-out")).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: /./ })).toHaveCount(
      0,
    );
  }
  // Declined in this tab, but accepted in another one before.
  await open(page, "/lab/offer-pending?late=accepted");
  await button(page, "Decline").click();
  await expect(title(page)).toHaveText("The ticket is yours");
  await expect(late).toBeVisible();
  await expect(page.locator(".ticket-out")).toHaveCount(0);
});

test("keeps the offer when the answer does not arrive", async ({ page }) => {
  await open(page, "/lab/offer-pending?answer=offline");
  await button(page, "Accept ticket").click();
  await expect(
    main(page).getByRole("alert").filter({ hasText: "retry" }),
  ).toBeVisible();
  await expect(button(page, "Accept ticket")).toBeEnabled();
  await expect(button(page, "Accept ticket")).toBeFocused();
});

test("lets the sender share the link and take the offer back", async ({
  page,
}) => {
  await open(page, "/lab/offer-sent-pending");
  await expect(title(page)).toHaveText("Waiting for arif@example.com");
  await expect(main(page)).toContainText(
    "TixWix can only tell somebody who has an account",
  );
  await expect(button(page, "Share link")).toBeVisible();
  await button(page, "Take offer back").click();
  await expect(title(page)).toHaveText("You took the offer back");
  await expect(title(page)).toBeFocused();
  await open(page, "/lab/offer-sent-pending?late=accepted");
  await button(page, "Take offer back").click();
  await expect(title(page)).toHaveText("Your ticket was accepted");
  await expect(page.getByText("Your answer came too late.")).toBeVisible();
});

test("asks a visitor to sign in without saying that there is an offer", async ({
  page,
}) => {
  await open(page, "/lab/offer-signed-out");
  await expect(title(page)).toHaveText("A ticket may be waiting for you");
  for (const [name, path] of [
    ["Sign in", "/login"],
    ["Create account", "/register"],
  ])
    await expect(main(page).getByRole("link", { name })).toHaveAttribute(
      "href",
      new RegExp(`^${path}\\?next=%2Ftransfers%2F1ab`),
    );
});

test("tells the wrong account which address it has", async ({ page }) => {
  await open(page, "/lab/offer-missing");
  await expect(title(page)).toHaveText("There is no offer here for you");
  await expect(main(page)).toContainText("signed in as nadia@example.com");
  await expect(main(page)).toContainText(
    "opens only for the email address it was sent to",
  );
  await expect(button(page, "Use another account")).toBeVisible();
});

for (const screen of ["offer-long", "offer-sent-long"])
  test(`long names and Bangla fit on ${screen}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, `/lab/${screen}`);
    await fits(page);
    expect(
      await page
        .locator("[data-slot=stub], h1")
        .evaluateAll((boxes) =>
          boxes.every((box) => box.scrollWidth <= box.clientWidth),
        ),
    ).toBe(true);
    await expect(main(page).locator("[lang=bn]").first()).toBeVisible();
  });

test("shows what somebody was given, and nothing about money", async ({
  page,
}) => {
  for (const [screen, count] of [
    ["tickets-given", 3],
    ["tickets-given-one", 1],
  ] as const) {
    await open(page, `/lab/${screen}`);
    await expect(main(page).getByText("From Nusrat Jahan")).toBeVisible();
    const cards = page.getByRole("region", { name: "Tickets" });
    await expect(cards.getByRole("img", { name: /^Admission/ })).toHaveCount(
      count,
    );
    await expect(cards.getByRole("link", { name: /^Download/ })).toHaveCount(
      count,
    );
    await expect(cards.getByRole("button", { name: /^Send/ })).toHaveCount(
      count,
    );
    await expect(
      page.getByText(/^Refunds go to the person who bought the tickets?\.$/),
    ).toHaveCount(1);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(main(page)).not.toContainText(/BDT|paid|price/i);
    await fits(page);
  }
});

test("My tickets shows offers first, then what was given and bought", async ({
  page,
}) => {
  await open(page, "/lab/my-tickets-given");
  await expect(
    main(page).getByRole("heading", { level: 2 }).allTextContents(),
  ).resolves.toEqual(["2 tickets are waiting for you", "Upcoming", "Past"]);
  const offers = page.getByRole("region", { name: /waiting for you/ });
  await expect(offers.getByRole("listitem").first()).toContainText(
    "Main D5, from Nusrat Jahan",
  );
  const upcoming = page.getByRole("region", { name: "Upcoming" });
  await expect(upcoming).toContainText(
    "3 tickets: Main D5, Main D6 and Standing floor",
  );
  await expect(upcoming.getByText("From Nusrat Jahan")).toHaveCount(1);
  await expect(
    upcoming.getByRole("link", { name: /^View tickets/ }).first(),
  ).toHaveAttribute("href", /^\/tickets\/1ab/);
  await expect(page.getByRole("region", { name: "Past" })).toContainText(
    "From Nusrat Jahan",
  );
  await offers.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/lab\/offer-pending$/);
});

test("My account shows a waiting ticket above everything else", async ({
  page,
}) => {
  await open(page, "/lab/account-offered");
  await expect(
    main(page).getByRole("heading", { level: 2 }).first(),
  ).toHaveText("A ticket is waiting for you");
  await expect(
    page.getByRole("link", {
      name: "See the offer of Main D5 for Monsoon Static",
    }),
  ).toBeInViewport();
});

test("a notice opens the ticket, or else the offer", async ({ page }) => {
  await open(page, "/lab/inbox");
  await expect(page.getByRole("link", { name: "Open offer" })).toHaveAttribute(
    "href",
    /^\/transfers\/1ab/,
  );
  await expect(page.getByRole("link", { name: "Open ticket" })).toHaveAttribute(
    "href",
    /^\/tickets\/1ab/,
  );
  await expect(page.getByRole("link", { name: "Open booking" })).toHaveCount(2);
  await expect(
    page.getByRole("link", { name: "Open waitlist entry" }),
  ).toHaveCount(1);
});
