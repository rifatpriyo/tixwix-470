import { expect, test, type Page } from "@playwright/test";
import { fits, open } from "./open";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });
const region = (page: Page, name: string) => page.getByRole("region", { name });
const stars = (page: Page, count: number) =>
  page.getByRole("radio", {
    name: count === 1 ? "1 star" : `${count} stars`,
    exact: true,
  });

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

test("writes a review with the keyboard alone, and goes on from what replaced it", async ({
  page,
}) => {
  await open(page, "/lab/my-reviews");
  const waiting = region(page, "How was it?");
  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  await button(page, "Write a review of Monsoon Static").focus();
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "How was it?" });
  await expect(form).toContainText("Monsoon Static");
  await expect(form).toContainText(
    "Everybody can read this, with your name: Nusrat Jahan",
  );
  await expect(stars(page, 1)).toBeFocused();
  await expect(stars(page, 1)).not.toBeChecked();

  // Without stars it says so, and the stars have the focus.
  await form.getByLabel("What should others know? (optional)").focus();
  await page.keyboard.type("Clear sound.");
  await form.getByRole("button", { name: "Send review" }).focus();
  await page.keyboard.press("Enter");
  await expect(form.getByText("Choose 1 to 5 stars.")).toBeVisible();
  await expect(stars(page, 1)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(form.getByText("Choose 1 to 5 stars.")).toHaveCount(0);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await expect(stars(page, 4)).toBeChecked();
  await expect(form.getByText("4 stars", { exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(form.getByRole("textbox")).toHaveValue("Clear sound.");
  await expect(form.getByRole("textbox")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  const thanks = page.getByRole("dialog", { name: "Thank you" });
  await expect(
    thanks.getByRole("heading", { name: "Thank you" }),
  ).toBeFocused();
  await expect(thanks).toContainText("Everybody can read your review now.");
  await expect(
    thanks.getByRole("link", { name: "See the event’s reviews" }),
  ).toHaveAttribute("href", "/events/lab-0#reviews");
  await page.keyboard.press("Escape");
  await expect(thanks).toHaveCount(0);

  await expect(waiting.getByRole("listitem")).toHaveCount(1);
  const written = region(page, "Your reviews").getByRole("listitem").first();
  await expect(written).toContainText("Clear sound.");
  await expect(
    written.getByRole("img", { name: "4 stars out of 5" }),
  ).toBeVisible();
  await expect(
    button(page, "Edit your review of Monsoon Static"),
  ).toBeFocused();
});

test("keeps what was typed when the dialog is closed, and counts characters", async ({
  page,
}) => {
  await open(page, "/lab/my-reviews");
  const start = button(page, "Write a review of Monsoon Static");
  await start.click();
  const text = page.getByRole("textbox", { name: /What should others know/ });
  await expect(text).toHaveAccessibleDescription("");
  // Each is one character here, as for the database, and two for JavaScript.
  await text.fill("🎉".repeat(950));
  await expect(text).toHaveAccessibleDescription("50 characters left");
  await stars(page, 5).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(start).toBeFocused();
  await start.click();
  await expect(stars(page, 5)).toBeChecked();
  await expect(text).toHaveValue("🎉".repeat(950));

  await text.fill("x".repeat(1001));
  await expect(text).toHaveAccessibleDescription(
    "The text is 1 character too long.",
  );
  await expect(text).toHaveAttribute("aria-invalid", "true");
  await button(page, "Send review").click();
  await expect(text).toBeFocused();
  await expect(page.getByRole("dialog", { name: "How was it?" })).toBeVisible();
  await text.fill("x".repeat(1000));
  await expect(text).toHaveAccessibleDescription("0 characters left");
  await button(page, "Send review").click();
  await expect(page.getByRole("dialog", { name: "Thank you" })).toBeVisible();
});

test("says why a review was not taken, and keeps it", async ({ page }) => {
  await open(page, "/lab/review-refused");
  const form = page.getByRole("dialog", { name: "How was it?" });
  await expect(form.getByRole("alert")).toHaveText(
    "You can review this event when it is over.",
  );
  await expect(button(page, "Send review")).toBeFocused();
  await expect(stars(page, 4)).toBeChecked();
  await form.getByRole("textbox").fill("Another try.");
  await button(page, "Send review").click();
  await expect(page.getByRole("dialog", { name: "Thank you" })).toBeVisible();
});

test("switches the button off while a review is on its way", async ({
  page,
}) => {
  await open(page, "/lab/review-sending");
  await expect(button(page, "Sending…")).toBeDisabled();
});

test("says why a review is hidden, and that a change does not show it", async ({
  page,
}) => {
  await open(page, "/lab/my-reviews");
  const hidden = region(page, "Your reviews")
    .getByRole("listitem")
    .filter({ hasText: "An administrator hid this review" });
  await expect(hidden).toHaveCount(1);
  await expect(hidden).toContainText(
    "Please say what went wrong without insulting anybody.",
  );
  await expect(hidden).toContainText(
    "It stays hidden until an administrator shows it again.",
  );
  await hidden.getByRole("button", { name: /^Edit your review/ }).click();
  const form = page.getByRole("dialog", { name: "Edit your review" });
  await expect(stars(page, 1)).toBeChecked();
  await expect(form.getByRole("textbox")).toHaveValue(
    "The man at the door is an idiot.",
  );
  await stars(page, 2).check();
  await form.getByRole("textbox").fill("We waited an hour at the door.");
  await button(page, "Send review").click();
  await expect(page.getByRole("dialog", { name: "Thank you" })).toBeVisible();
  await button(page, "Done").click();
  await expect(hidden).toContainText("We waited an hour at the door.");
  await expect(hidden).toContainText("An administrator hid this review");
});

test("asks on My tickets until every event is reviewed", async ({ page }) => {
  await open(page, "/lab/my-tickets-review");
  const headings = page.getByRole("main").getByRole("heading", { level: 2 });
  await expect(headings).toHaveText(["Upcoming", "How was it?", "Past"]);
  await fits(page);
  const review = async (index: number) => {
    await button(page, /^Write a review of/)
      .nth(index)
      .click();
    await stars(page, 3).check();
    await button(page, "Send review").click();
    await expect(
      page.getByRole("heading", { name: "Thank you" }),
    ).toBeFocused();
    await button(page, "Done").click();
  };
  await review(1);
  await expect(button(page, /^Write a review of/)).toHaveCount(1);
  const note = page.getByText(/^Your review of .* is saved/);
  await expect(note).toBeFocused();
  await review(0);
  // The card and its heading are gone. What took their place has the focus.
  await expect(headings).toHaveText(["Upcoming", "Past"]);
  await expect(note).toContainText("Monsoon Static");
  await expect(note).toBeFocused();
  await expect(note.getByRole("link", { name: "My reviews" })).toHaveAttribute(
    "href",
    "/dashboard/reviews",
  );
});

test("shows reviews below the tickets, and leads there from the organizer", async ({
  page,
}) => {
  await open(page, "/lab/event-reviews");
  await fits(page);
  const reviews = region(page, "Reviews");
  await expect(reviews).toContainText("From people who were there");
  await expect(reviews).toContainText("4.3");
  await expect(reviews).toContainText("out of 5 from 214 people");
  await expect(
    reviews.getByRole("listitem").filter({ hasText: /^5 stars/ }),
  ).toHaveText("5 stars129 people");
  await expect(reviews).toContainText(
    "All events by Northside League: 4.2 out of 5 from 1,289 reviews",
  );
  // Ten, and the eleventh only says that there is another page.
  await expect(reviews.getByRole("heading", { level: 3 })).toHaveCount(10);
  // What people write is text. It keeps its lines, its language and its place.
  await expect(reviews).toContainText("<b>Best night of the year</b>");
  await expect(reviews.locator("b")).toHaveCount(0);
  await expect(reviews.getByText(/খুব ভালো/)).toHaveAttribute("lang", "bn");
  await expect(reviews.getByText(/عرض جميل/)).toHaveCSS("direction", "rtl");
  await expect(
    reviews.getByRole("heading", { name: "A TixWix customer" }),
  ).toBeVisible();
  const [tickets, section] = await Promise.all(
    [page.locator("#tickets"), reviews].map((part) => part.boundingBox()),
  );
  expect(section!.y).toBeGreaterThan(tickets!.y + tickets!.height - 1);

  await page
    .getByRole("link", { name: "4.2 out of 5 from 1,289 reviews" })
    .click();
  await expect(
    reviews.getByRole("heading", { name: "Reviews", exact: true }),
  ).toBeInViewport();
  await reviews.getByRole("link", { name: "Next page" }).click();
  await expect(page).toHaveURL(/event-reviews-last/);
  await expect(reviews.getByRole("heading", { level: 3 })).toHaveCount(2);
  await expect(reviews.getByRole("link", { name: "Next page" })).toHaveCount(0);
});

test("shows only the organizer's average, or nothing at all", async ({
  page,
}) => {
  await open(page, "/lab/event-reviews-organizer");
  await expect(region(page, "Reviews")).toContainText(
    "Nobody has reviewed this event yet. Other events by Northside League: 4.2 out of 5 from 1,289 reviews",
  );
  await expect(region(page, "Reviews").getByRole("listitem")).toHaveCount(0);
  await open(page, "/lab/event");
  await expect(region(page, "Reviews")).toHaveCount(0);
  await expect(page.getByText(/out of 5/)).toHaveCount(0);
  await open(page, "/lab/event-reviews-one");
  await expect(region(page, "Reviews")).toContainText("out of 5 from 1 person");
  // The same average twice would say nothing.
  await expect(region(page, "Reviews")).not.toContainText("All events by");
});

test.describe("with a finger", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test("writes a review by touch, with stars that are easy to hit", async ({
    page,
  }) => {
    await open(page, "/lab/my-tickets-review");
    await button(page, "Write a review of Monsoon Static").tap();
    for (const count of [1, 2, 3, 4, 5]) {
      const box = (await stars(page, count).boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await stars(page, 5).tap();
    await expect(stars(page, 5)).toBeChecked();
    await button(page, "Send review").tap();
    await expect(page.getByRole("dialog", { name: "Thank you" })).toBeVisible();
    await fits(page);
  });
});

test("reports a review with the keyboard, and says no more than thank you", async ({
  page,
}) => {
  await open(page, "/lab/event-reviews-signed-in");
  const report = button(page, "Report the review by Nusrat Jahan");
  await report.focus();
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "Report this review" });
  await expect(form).toContainText("By Nusrat Jahan");
  const first = form.getByRole("radio", { name: "It is insulting or hateful" });
  await expect(form.getByRole("radio")).toHaveCount(4);
  await form.getByRole("button", { name: "Send report" }).focus();
  await page.keyboard.press("Enter");
  await expect(form.getByText("Choose a reason.")).toBeVisible();
  await expect(first).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await expect(
    form.getByRole("radio", {
      name: "It says something private about somebody",
    }),
  ).toBeChecked();
  await expect(form.getByText("Choose a reason.")).toHaveCount(0);

  // An answer that is no answer keeps the form as it was.
  const note = form.getByRole("textbox");
  await note.fill("refused");
  await button(page, "Send report").click();
  await expect(form.getByRole("alert")).toHaveText(
    "This resource is unavailable.",
  );
  await expect(button(page, "Send report")).toBeFocused();
  await note.fill("My phone number is in it.");
  await button(page, "Send report").click();
  const thanks = page.getByRole("dialog", { name: "Thank you" });
  await expect(thanks).toContainText("An administrator will read it.");
  await expect(
    thanks.getByRole("heading", { name: "Thank you" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(report).toBeFocused();
});

test("does not offer to report one's own review", async ({ page }) => {
  await open(page, "/lab/event-reviews-signed-in");
  const mine = region(page, "Reviews")
    .getByRole("listitem")
    .filter({ hasText: "We left at the interval." });
  await expect(mine).toContainText("This is your review.");
  await expect(mine.getByRole("button")).toHaveCount(0);
  await expect(
    mine.getByRole("link", { name: "Edit your review" }),
  ).toHaveAttribute("href", "/dashboard/reviews");
  await expect(button(page, /^Report the review by/)).toHaveCount(9);
});

test("leads somebody who is signed out to the sign-in page and back", async ({
  page,
}) => {
  await open(page, "/lab/event-reviews?reviews=2");
  // Nobody is signed in, so everything can be reported and nothing was asked.
  await expect(button(page, /^Report the review by/)).toHaveCount(10);
  await button(page, "Report the review by Mitu").click();
  const dialog = page.getByRole("dialog", { name: "Report this review" });
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent("/lab/event-reviews?reviews=2#reviews")}`,
  );
  // The session can also end while the page is open.
  await open(page, "/lab/event-reviews-signed-in");
  await button(page, "Report the review by Mitu").click();
  await dialog.getByRole("radio").first().check();
  await dialog.getByRole("textbox").fill("signed out");
  await button(page, "Send report").click();
  await expect(dialog.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("an administrator reads why, keeps one and hides another with a reason", async ({
  page,
}) => {
  await open(page, "/lab/admin-reviews");
  await fits(page);
  const cases = page
    .getByRole("main")
    .locator("li")
    .filter({ has: page.getByRole("heading", { level: 2 }) });
  await expect(cases).toHaveCount(4);
  await expect(cases.first()).toContainText("Reported 2 times");
  await expect(cases.first()).toContainText("It is insulting or hateful");
  await expect(cases.first()).toContainText(
    "He writes this under every concert.",
  );
  // What was decided before stands there with the words from then.
  await expect(cases.nth(1)).toContainText(
    "The author changed this review after the last decision.",
  );
  await expect(cases.nth(1)).toContainText(
    "The author changed the review after this report.",
  );
  await expect(cases.nth(1)).toContainText("Decided before");
  await expect(cases.nth(2)).toContainText("It is still hidden.");
  await expect(cases.nth(2)).toContainText("The man at the door is an idiot.");

  const hide = button(page, /^Hide the review by Farhan/);
  const reason = cases.first().getByLabel("Reason for hiding it");
  await expect(reason).toHaveAccessibleDescription(
    "The author will read this.",
  );
  await hide.click();
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAttribute("aria-invalid", "true");
  await reason.fill("Please do not insult people.");
  await hide.click();
  await expect(cases).toHaveCount(3);
  await expect(
    page.getByText("The review by Farhan is hidden. The author can read why."),
  ).toBeFocused();

  await button(page, /^Keep the review by আরিফ হোসেন/).click();
  await expect(cases).toHaveCount(2);
  await expect(
    page.getByText(/These words are not listed again\.$/),
  ).toBeFocused();
  await button(page, /^Show again the review by A TixWix customer/).click();
  await expect(cases).toHaveCount(1);
  await expect(page.getByText(/is on the page again\.$/)).toBeFocused();
});

test("reads a review again that its author changed meanwhile, and keeps the reason", async ({
  page,
}) => {
  await open(page, "/lab/admin-reviews");
  const one = page
    .getByRole("main")
    .locator("li")
    .filter({ has: page.getByRole("button", { name: /review by Mitu/ }) });
  await expect(one).toContainText("No text, only stars.");
  await one
    .getByLabel("Reason for hiding it")
    .fill("This is an advertisement.");
  await one.getByRole("button", { name: /^Hide/ }).click();
  await expect(one.getByRole("alert")).toHaveText(
    "The author changed this review. Read it again.",
  );
  await expect(one.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(one).toContainText("Come to my shop in Mirpur 10");
  await expect(one.getByLabel("Reason for hiding it")).toHaveValue(
    "This is an advertisement.",
  );
  await one.getByRole("button", { name: /^Hide/ }).click();
  await expect(one).toHaveCount(0);
  await expect(page.getByText(/^The review by Mitu is hidden/)).toBeFocused();
});

test("says when another administrator was faster", async ({ page }) => {
  await open(page, "/lab/admin-reviews?late=1");
  await button(page, /^Keep the review by Farhan/).click();
  await expect(
    page.getByText(
      "The review by Farhan was not changed: Another administrator has already decided.",
    ),
  ).toBeVisible();
  await expect(button(page, /review by Farhan/)).toHaveCount(0);
});

test("lists what is hidden, and shows one again", async ({ page }) => {
  await open(page, "/lab/admin-reviews");
  const filters = page.getByRole("navigation", { name: "Reviews to show" });
  await filters.getByRole("link", { name: "Hidden" }).click();
  await expect(page).toHaveURL(/list=hidden/);
  await expect(filters.getByRole("link", { name: "Hidden" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(button(page, /^Show again/)).toHaveCount(2);
  // One that nobody changed can be shown again, and not hidden twice.
  await expect(button(page, /^Hide the review by Best Deals/)).toHaveCount(0);
  await button(page, /^Show again the review by Best Deals/).click();
  await expect(button(page, /^Show again/)).toHaveCount(1);
});
