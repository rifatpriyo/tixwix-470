import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import type { RatingCase, Visit } from "../../src/lib/ratings";
import { apiAs, buy, checkIn, endEvent, type Person } from "./api";
import {
  another,
  button,
  fits,
  onlyTheStandIn,
  person,
  ready,
  seed,
  signIn,
} from "./support";

// Reviews by people who were there: the site itself on the real migrations, on an
// embedded database. Nothing here is Supabase.
test.beforeAll(({ request }) => onlyTheStandIn(request));

type Event = Awaited<ReturnType<typeof seed>>;
/** Nusrat (customer) buys three tickets, gives one to Arif (customer_b) and one to
    somebody who stays at home (other). Nusrat and Arif are let in. */
export async function evening(request: APIRequestContext, over = true) {
  const event: Event = await seed(request);
  const [host, nusrat, arif, other, admin] = await Promise.all(
    ["host", "customer", "customer_b", "other", "admin"].map((role) =>
      apiAs(request, person(event, role)),
    ),
  );
  const bought = await buy(nusrat, event.slug, { seats: ["A1", "A2", "A3"] });
  const [first, second, third] = bought.tickets;
  const give = async (id: string, to: Person) => {
    const { body } = await nusrat.send(`tickets/${id}/transfer`, {
      email: to.email,
    });
    await to.send(`transfers/${body.transfer.id}`, { action: "accept" });
    return (await to.send("transfers")).body.tickets[0].code as string;
  };
  const code = await give(second.id, arif);
  await give(third.id, other);
  for (const one of [first.code, code])
    expect(
      await checkIn(host, event.event_id, bought.session, one),
    ).toMatchObject({ status: "accepted" });
  if (over) await endEvent(request, event.event_id);
  return { event, bought, host, nusrat, arif, other, admin };
}
export const write = (who: Person, event: Event, stars: number, body = "") =>
  who.send("me/reviews", { event_id: event.event_id, stars, body });

test("people who were there review an event, and an administrator hides an insult", async ({
  request,
}) => {
  const { event, bought, host, nusrat, arif, other, admin } = await evening(
    request,
    false,
  );
  const visits = async (who: Person): Promise<Visit[]> => {
    const { status, body } = await who.send("me/reviews");
    expect(status).toBe(200);
    return body.visits;
  };
  /** Without an account, as every visitor reads it. */
  const read = async (page = 1) => {
    const reply = await request.get(
      `/api/events/${event.slug}/reviews?page=${page}`,
    );
    expect(reply.status()).toBe(200);
    return reply.json();
  };
  const waiting = async (id: string, list = "waiting") => {
    const { body } = await admin.send(`admin/reviews?list=${list}`);
    return (body.cases as RatingCase[]).find((one) => one.id === id);
  };
  const decide = (id: string, version: number, action: string, note = "") =>
    admin.send(`admin/reviews/${id}`, { version, action, note });

  // Not before it is over.
  expect(await write(nusrat, event, 5)).toMatchObject({
    status: 409,
    body: { error: "You can review this event when it is over." },
  });
  expect(await visits(nusrat)).toEqual([]);
  await endEvent(request, event.event_id);

  expect(await visits(nusrat)).toMatchObject([
    { event_id: event.event_id, slug: event.slug, review: null },
  ]);
  expect(await visits(arif)).toHaveLength(1);
  expect(await visits(other)).toEqual([]);
  for (const who of [other, host])
    expect((await write(who, event, 1)).status).toBe(409);
  const mine = (await write(nusrat, event, 5, "Great sound.")).body.review;
  const insult = (await write(arif, event, 1, "The singer is a fool.")).body
    .review;
  expect(await read()).toMatchObject({
    ratings: {
      count: 2,
      average: 3,
      spread: [1, 0, 0, 0, 1],
      organizer: { count: 2, average: 3 },
    },
    has_more: false,
  });
  expect((await read(2)).ratings.reviews).toEqual([]);

  // Sent again it is the same review. With other stars it is that one, changed.
  expect((await write(nusrat, event, 5, " Great sound. ")).body.review).toEqual(
    mine,
  );
  expect((await write(nusrat, event, 4, "Great sound.")).body.review.id).toBe(
    mine.id,
  );
  const shown = (await read()).ratings.reviews;
  expect(shown).toHaveLength(2);
  expect(shown.map(({ edited }: { edited: boolean }) => edited).sort()).toEqual(
    [false, true],
  );

  // Somebody who was not there can still report.
  expect(
    (await arif.send(`reviews/${insult.id}/report`, { reason: "spam" })).status,
  ).toBe(409);
  for (const who of [other, host, other])
    expect(
      await who.send(`reviews/${insult.id}/report`, {
        reason: "offensive",
        note: "About the singer.",
      }),
    ).toMatchObject({ status: 200, body: { reported: true } });
  expect((await read()).ratings.count).toBe(2);
  expect(await waiting(mine.id)).toBeUndefined();
  const found = (await waiting(insult.id))!;
  expect(found.reports).toHaveLength(2);
  expect((await decide(insult.id, found.version, "hide")).status).toBe(422);
  expect(
    await decide(insult.id, found.version, "hide", "Please do not insult."),
  ).toMatchObject({
    status: 200,
    body: { case: { hidden_reason: "Please do not insult.", waiting: false } },
  });
  expect((await decide(insult.id, 1, "keep")).status).toBe(409);
  expect(await read()).toMatchObject({ ratings: { count: 1, average: 4 } });

  // Its author reads why, improves it, and waits.
  expect((await visits(arif))[0].review?.hidden_reason).toBe(
    "Please do not insult.",
  );
  await write(arif, event, 2, "The singing was not for me.");
  expect((await read()).ratings.count).toBe(1);
  expect((await decide(insult.id, 1, "restore")).status).toBe(409);
  const changed = (await waiting(insult.id))!;
  expect(changed).toMatchObject({
    version: 2,
    body: "The singing was not for me.",
    decisions: [{ action: "hide", body: "The singer is a fool." }],
  });
  expect((await decide(insult.id, 2, "restore")).status).toBe(200);
  expect(await waiting(insult.id, "hidden")).toBeUndefined();
  expect(await read()).toMatchObject({
    ratings: { count: 2, average: 3, spread: [0, 1, 0, 1, 0] },
  });

  // What everybody reads has names and no more about anybody.
  const text = JSON.stringify(await read());
  for (const secret of [
    nusrat.email,
    arif.email,
    host.email,
    ...event.users.map(({ id }) => id),
    bought.booking,
    ...bought.tickets.flatMap(({ id, code }) => [id, code]),
    "singer is a fool",
  ])
    expect(text).not.toContain(secret);
});

const reviews = (page: Page) => page.getByRole("region", { name: "Reviews" });
const review = (page: Page, text: string) =>
  reviews(page).getByRole("listitem").filter({ hasText: text });
/** Users are named after their role in the stand-in. */
const nameOf = async (who: Person) =>
  (await who.send("me")).body.profile.display_name as string;

test("a review is written, reported, hidden, improved and shown again", async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const { event, arif, nusrat } = await evening(request);
  const address = `/events/${event.slug}`;
  const title = (await arif.send("me/reviews")).body.visits[0]
    .event_title as string;
  await write(nusrat, event, 4, "Great sound.");
  const [author, name] = [person(event, "customer_b"), await nameOf(arif)];

  // Arif, with the keyboard alone, the morning after.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, author);
  await page.goto("/dashboard/tickets");
  await expect(page.getByRole("region", { name: "How was it?" })).toContainText(
    title,
  );
  await ready(page);
  await button(page, `Write a review of ${title}`).focus();
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "How was it?" });
  await expect(form).toContainText(
    `Everybody can read this, with your name: ${name}`,
  );
  await expect(page.getByRole("radio", { name: "1 star" })).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.type("The singer is a fool.");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByText(/^Your review of .* is saved/)).toBeFocused();
  await expect(page.getByRole("heading", { name: "How was it?" })).toHaveCount(
    0,
  );

  // A reader who was not there finds it below the tickets, and reports it.
  const reader = await browser.newPage();
  await reader.goto(address);
  await expect(reviews(reader)).toContainText("out of 5 from 2 people");
  await expect(reviews(reader)).toContainText("2.5");
  await expect(
    reader.getByRole("link", { name: "2.5 out of 5 from 2 reviews" }),
  ).toHaveAttribute("href", "#reviews");
  await ready(reader);
  await button(reader, `Report the review by ${name}`).click();
  await reader
    .getByRole("dialog")
    .getByRole("link", { name: "Sign in" })
    .click();
  await expect(reader).toHaveURL(/\/login\?next=/);
  const someone = person(event, "other");
  await reader.getByLabel("Email address").fill(someone.email);
  await reader.getByLabel("Password", { exact: true }).fill(someone.password);
  await button(reader, "Sign in").click();
  await expect(reader).toHaveURL(new RegExp(`${address}#reviews$`));
  await ready(reader);
  await button(reader, `Report the review by ${name}`).click();
  await reader
    .getByRole("radio", { name: "It is insulting or hateful" })
    .check();
  await reader.getByRole("textbox").fill("About the singer.");
  await button(reader, "Send report").click();
  await expect(reader.getByRole("dialog")).toContainText(
    "An administrator will read it.",
  );
  await button(reader, "Done").click();
  await expect(review(reader, "The singer is a fool.")).toBeVisible();

  // Its author cannot report it, only change it.
  await page.goto(address);
  await expect(review(page, "The singer is a fool.")).toContainText(
    "This is your review.",
  );
  await expect(button(page, `Report the review by ${name}`)).toHaveCount(0);

  // The administrator reads it. Meanwhile Arif changes a word.
  const admin = await another(browser, person(event, "admin"));
  await admin.goto("/admin/reviews");
  const waiting = admin
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: admin.getByRole("heading", { name: title }) });
  await expect(waiting).toContainText("The singer is a fool.");
  await expect(waiting).toContainText("About the singer.");
  await expect(waiting).not.toContainText(someone.email);
  await ready(admin);
  await write(arif, event, 1, "The singer is an utter fool.");
  await waiting
    .getByLabel("Reason for hiding it")
    .fill("Please do not insult anybody.");
  const hide = waiting.getByRole("button", { name: /^Hide/ });
  await hide.click();
  await expect(waiting.getByRole("alert")).toHaveText(
    "The author changed this review. Read it again.",
  );
  await expect(waiting).toContainText("The singer is an utter fool.");
  await expect(waiting.getByLabel("Reason for hiding it")).toHaveValue(
    "Please do not insult anybody.",
  );
  await hide.click();
  await expect(waiting).toHaveCount(0);

  // Gone from the page and from the averages.
  await reader.reload();
  await expect(reviews(reader)).toContainText("out of 5 from 1 person");
  await expect(reviews(reader)).toContainText("4.0");
  await expect(reader.getByText(/utter fool/)).toHaveCount(0);

  // Arif reads why, and improves it.
  await page.goto("/dashboard/reviews");
  await expect(page.getByRole("main")).toContainText(
    "An administrator hid this review.",
  );
  await expect(page.getByRole("main")).toContainText(
    "Please do not insult anybody.",
  );
  await ready(page);
  await button(page, `Edit your review of ${title}`).click();
  await page.getByRole("radio", { name: "2 stars" }).check();
  await page.getByRole("textbox").fill("The singing was not for me.");
  await button(page, "Send review").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Your review stays hidden until an administrator shows it again.",
  );
  await reader.reload();
  await expect(reviews(reader)).toContainText("out of 5 from 1 person");

  await admin.goto("/admin/reviews");
  await expect(waiting).toContainText(
    "The author changed this review after it was hidden.",
  );
  await expect(waiting).toContainText("The singing was not for me.");
  await expect(waiting).toContainText("The singer is an utter fool.");
  await ready(admin);
  await waiting.getByRole("button", { name: /^Show again/ }).click();
  await expect(waiting).toHaveCount(0);
  await reader.reload();
  await expect(reviews(reader)).toContainText("out of 5 from 2 people");
  await expect(reviews(reader)).toContainText("3.0");
  await expect(review(reader, "The singing was not for me.")).toContainText(
    "Edited",
  );
  await admin.context().close();
  await reader.context().close();
});

test("the event's page shows its reviews without JavaScript, and nobody else gets the lists", async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const { event, nusrat, arif } = await evening(request);
  const address = `/events/${event.slug}`;
  const attack = `<script>document.title="x"</script><img src=x onerror="document.title='x'">`;
  await write(nusrat, event, 5, attack);
  await write(arif, event, 4, `${"x".repeat(900)}\n🎉🎉\nعرض جميل`);

  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto(`${address}?reviews=1`);
  await expect(reviews(plain)).toBeVisible();
  await expect(reviews(plain)).toContainText("out of 5 from 2 people");
  await expect(review(plain, attack)).toBeVisible();
  await expect(plain.getByText("From people who were there")).toBeVisible();
  // A button that needs a script is not there without one.
  await expect(plain.getByRole("button", { name: /^Report/ })).toHaveCount(0);
  await plain.goto(`${address}?reviews=2`);
  await expect(reviews(plain)).toContainText("There are no more reviews.");
  await reviews(plain).getByRole("link", { name: "Previous page" }).click();
  await expect(review(plain, attack)).toBeVisible();
  await context.close();

  // It is text, on a narrow page too.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(address);
  await expect(review(page, attack)).toBeVisible();
  await fits(page);
  await expect(page).not.toHaveTitle("x");

  // The administrator's page is for nobody else.
  await page.goto("/admin/reviews");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/dashboard/reviews");
  await expect(page).toHaveURL("/login?next=%2Fdashboard%2Freviews");
  for (const role of ["host", "customer"]) {
    const somebody = await another(browser, person(event, role));
    await somebody.goto("/admin/reviews");
    await expect(somebody).toHaveURL(/\/dashboard\?notice=access$/);
    await expect(
      somebody.getByRole("link", { name: "Reported reviews" }),
    ).toHaveCount(0);
    await somebody.context().close();
  }
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test("reviews an event by touch, and changes it later", async ({
    page,
    request,
  }) => {
    const { event, other } = await evening(request);
    await signIn(page, person(event, "customer"));
    await page.goto("/dashboard/reviews");
    await fits(page);
    await ready(page);
    await page.getByRole("button", { name: /^Write a review of/ }).tap();
    await page.getByRole("radio", { name: "5 stars" }).tap();
    await page.getByRole("textbox").fill("খুব ভালো লেগেছে।\nআবার যাব।");
    await button(page, "Send review").tap();
    await page.getByRole("link", { name: "See the event’s reviews" }).tap();
    await expect(page).toHaveURL(new RegExp(`/events/${event.slug}#reviews$`));
    const mine = review(page, "খুব ভালো লেগেছে।");
    await expect(mine).toContainText("This is your review.");
    await fits(page);
    await mine.getByRole("link", { name: "Edit your review" }).tap();
    await ready(page);
    await page.getByRole("button", { name: /^Edit your review of/ }).tap();
    await expect(page.getByRole("radio", { name: "5 stars" })).toBeChecked();
    await page.getByRole("radio", { name: "4 stars" }).tap();
    await button(page, "Send review").tap();
    await expect(
      page.getByRole("heading", { name: "Thank you" }),
    ).toBeVisible();
    const { ratings } = (await other.send(`events/${event.slug}/reviews`)).body;
    expect(ratings).toMatchObject({
      count: 1,
      average: 4,
      reviews: [{ edited: true, body: "খুব ভালো লেগেছে।\nআবার যাব।" }],
    });
    // Somebody who stayed at home is not asked.
    expect((await other.send("me/reviews")).body.visits).toEqual([]);
  });
});
