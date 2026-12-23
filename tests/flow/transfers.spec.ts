import { expect, test } from "@playwright/test";
import type { Ticket } from "../../src/lib/checkout";
import { apiAs, buy, checkIn, deliverNotices } from "./api";
import { button, fits, onlyTheStandIn, person, seed, signIn } from "./support";

// Giving a ticket to somebody else: over the API, and from the ticket page. The
// database is embedded and has the real migrations, so its rules are the real ones.
test.beforeAll(({ request }) => onlyTheStandIn(request));

async function people(request: Parameters<typeof seed>[0]) {
  const event = await seed(request);
  const [host, buyer, friend, stranger] = await Promise.all(
    ["host", "customer", "customer_b", "other"].map((role) =>
      apiAs(request, person(event, role)),
    ),
  );
  return { event, host, buyer, friend, stranger };
}

test("a ticket changes hands and only the new code opens the door", async ({
  request,
}) => {
  const { event, host, buyer, friend, stranger } = await people(request);
  const bought = await buy(buyer, event.slug, { seats: ["A1", "A2"] });
  const [ticket, kept] = bought.tickets;
  const sendTo = (email: string) =>
    buyer.send(`tickets/${ticket.id}/transfer`, { email });

  const wrong = await sendTo("friend at example");
  expect(wrong.status).toBe(422);
  expect(wrong.body.fields.email).toHaveLength(1);
  expect((await sendTo(buyer.email)).status).toBe(409);
  const offered = await sendTo(` ${friend.email.toUpperCase()} `);
  expect(offered.status).toBe(201);
  const { transfer } = offered.body;
  expect(transfer).toMatchObject({
    role: "sender",
    state: "pending",
    to_email: friend.email,
    ticket_id: ticket.id,
  });
  // Again, to the same address: the same offer. To another: not while it waits.
  expect((await sendTo(friend.email)).body).toEqual({ transfer });
  expect((await sendTo(stranger.email)).status).toBe(409);

  const offer = `transfers/${transfer.id}`;
  const answer = (action: string) => ({ action });
  for (const reply of [
    await stranger.send(offer),
    await stranger.send(offer, answer("accept")),
    await stranger.send(`tickets/${ticket.id}/transfer`, {
      email: stranger.email,
    }),
    await stranger.send(`tickets/${ticket.id}/download`),
    await friend.send(`tickets/${ticket.id}/download`),
  ])
    expect(reply.status, reply.text).toBe(404);
  expect((await stranger.send("transfers")).body).toEqual({
    offers: [],
    tickets: [],
    page: 1,
    has_more: false,
  });

  const seen = await friend.send(offer);
  expect(seen.status).toBe(200);
  expect(seen.headers["cache-control"]).toContain("no-store");
  expect(seen.body.transfer).toMatchObject({
    role: "recipient",
    state: "pending",
    ticket_id: null,
    label: ticket.label,
  });
  expect((await friend.send("transfers")).body.offers).toEqual([
    seen.body.transfer,
  ]);
  // Each side has its own answers.
  expect((await friend.send(offer, answer("cancel"))).status).toBe(403);
  expect((await buyer.send(offer, answer("accept"))).status).toBe(403);
  expect((await friend.send(offer, answer("keep"))).status).toBe(422);

  const accepted = await friend.send(offer, answer("accept"));
  expect(accepted.status).toBe(200);
  expect(accepted.body.transfer).toMatchObject({
    state: "accepted",
    ticket_id: ticket.id,
  });
  // A second or late answer is no error. The state says how it stands.
  for (const [who, action] of [
    [friend, "accept"],
    [friend, "decline"],
    [buyer, "cancel"],
  ] as const) {
    const late = await who.send(offer, answer(action));
    expect(late.status).toBe(200);
    expect(late.body.transfer.state).toBe("accepted");
  }

  const { offers, tickets } = (await friend.send("transfers")).body;
  expect(offers).toEqual([]);
  const [held]: Ticket[] = tickets;
  expect(tickets).toHaveLength(1);
  expect(held).toMatchObject({ id: ticket.id, status: "valid" });
  expect(held.code).toMatch(/^[0-9A-F]{32}$/);
  expect(held.code).not.toBe(ticket.code);

  const mine = await buyer.send(`reservations/${bought.booking}/tickets`);
  expect(mine.body.tickets).toMatchObject([
    {
      id: ticket.id,
      status: "passed_on",
      code: "",
      transfer: { passed_to: friend.email },
    },
    { id: kept.id, status: "valid", code: kept.code },
  ]);
  expect(mine.text).not.toContain(held.code);

  const download = (who: typeof buyer) =>
    who.send(`tickets/${ticket.id}/download`);
  const file = await download(friend);
  expect(file.status).toBe(200);
  expect(file.text).toContain(held.code.match(/.{4}/g)!.join("-"));
  expect((await download(buyer)).status).toBe(409);
  expect((await download(stranger)).status).toBe(404);

  const { operations } = (
    await host.send(`host/events/${event.event_id}/operations`)
  ).body;
  expect(
    operations.sessions.find(({ id }: { id: string }) => id === bought.session),
  ).toMatchObject({ unused: 2, passed_on: 1 });

  const scan = (code: string) =>
    checkIn(host, event.event_id, bought.session, code);
  expect(await scan(ticket.code)).toEqual({
    status: "invalid",
    reason: "transferred",
  });
  expect(await scan(held.code)).toMatchObject({ status: "accepted" });
  expect(await scan(held.code)).toMatchObject({ status: "already_checked_in" });
  expect(await scan(ticket.code)).toMatchObject({ status: "invalid" });
  expect(await scan(kept.code)).toMatchObject({ status: "accepted" });
  const used = await friend.send(`tickets/${ticket.id}/transfer`, {
    email: buyer.email,
  });
  expect(used.status).toBe(409);
  expect(used.body.error).toBe("This ticket has been used.");
});

test("an offer that is declined, taken back or too late changes nothing", async ({
  request,
}) => {
  const { event, host, buyer, friend } = await people(request);
  const bought = await buy(buyer, event.slug, { seats: ["B1"] });
  const [ticket] = bought.tickets;
  const offer = async () => {
    const { body } = await buyer.send(`tickets/${ticket.id}/transfer`, {
      email: friend.email,
    });
    return `transfers/${body.transfer.id}`;
  };
  const state = async (
    who: typeof buyer,
    path: string,
    action: string,
  ): Promise<string> => {
    const { status, body } = await who.send(path, { action });
    expect(status).toBe(200);
    return body.transfer.state;
  };
  const declined = await offer();
  expect(await state(friend, declined, "decline")).toBe("declined");
  const canceled = await offer();
  expect(canceled).not.toBe(declined);
  expect(await state(buyer, canceled, "cancel")).toBe("canceled");
  expect(await state(friend, canceled, "accept")).toBe("canceled");
  const closed = await offer();
  expect(
    await checkIn(host, event.event_id, bought.session, ticket.code),
  ).toMatchObject({ status: "accepted" });
  expect(await state(friend, closed, "accept")).toBe("closed");
  expect((await friend.send("transfers")).body.tickets).toEqual([]);
});

test("a holder never learns what the ticket cost or who paid how", async ({
  page,
  request,
}) => {
  const { event, host, buyer, friend } = await people(request);
  const now = Date.now();
  const code = "GIVEAWAY10";
  const campaign = await host.send(`manage/events/${event.event_id}/promos`, {
    id: null,
    version: null,
    campaign: {
      code,
      kind: "percent",
      value: 10,
      starts_at: new Date(now - 60_000).toISOString(),
      ends_at: new Date(now + 3_600_000).toISOString(),
      minimum_subtotal_minor: 0,
      usage_limit: 10,
      per_customer_limit: 2,
      enabled: true,
    },
  });
  expect(campaign.status, campaign.text).toBe(201);
  const bought = await buy(buyer, event.slug, {
    seats: ["C1", "C2"],
    tickets: 1,
    promo: code,
  });
  const offers: string[] = [];
  for (const { id } of bought.tickets) {
    const { body } = await buyer.send(`tickets/${id}/transfer`, {
      email: friend.email,
    });
    offers.push(`transfers/${body.transfer.id}`);
  }
  await deliverNotices(request);
  friend.seen.length = 0;
  await friend.send("transfers");
  await friend.send("notifications");
  for (const path of offers) await friend.send(path);
  await friend.send(offers[2], { action: "decline" });
  for (const path of offers.slice(0, 2))
    await friend.send(path, { action: "accept" });
  const { body } = await friend.send("transfers");
  expect(body.tickets).toHaveLength(2);
  const [first, second]: Ticket[] = body.tickets;
  for (const { id } of [first, second])
    expect((await friend.send(`tickets/${id}/download`)).status).toBe(200);
  await friend.send(offers[0]);
  // The holder offers it on, and gets refused on the way too.
  const next = { email: "somebody-new@example.test" };
  expect((await friend.send(`tickets/${first.id}/transfer`, next)).status).toBe(
    201,
  );
  await friend.send(`tickets/${first.id}/transfer`, { email: buyer.email });
  await deliverNotices(request);
  const inbox = await friend.send("notifications");
  expect(
    inbox.body.entries.map((notice: { title: string }) => notice.title),
  ).toContain("The ticket is yours");
  for (const notice of inbox.body.entries)
    expect(notice).toMatchObject({
      booking_id: null,
      event_title: first.event_title,
    });
  await friend.send("tickets");
  await friend.send(`reservations/${bought.booking}/tickets`);

  // The pages that list what this person has.
  await signIn(page, person(event, "customer_b"));
  await expect(
    page.getByRole("region", { name: "Your next event" }),
  ).toContainText(first.event_title);
  friend.seen.push(await page.content());
  await page.goto("/dashboard/tickets");
  await expect(page.getByRole("region", { name: "Upcoming" })).toContainText(
    "2 tickets: General admission and Main C1",
  );
  friend.seen.push(await page.content());
  await page.goto("/dashboard/notifications");
  await expect(
    page.getByRole("heading", { name: "The ticket is yours" }).first(),
  ).toBeVisible();
  friend.seen.push(await page.content());

  const keys = (value: unknown): string[] =>
    value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, inner]) => [key, ...keys(inner)])
      : [];
  const secrets = [bought.booking, bought.attempt, buyer.email, code];
  // The buyer does get to see them, so they are written the way they would leak.
  await buyer.send("me");
  for (const secret of secrets) expect(buyer.seen.join()).toContain(secret);
  expect(friend.seen.length).toBeGreaterThan(15);
  for (const text of friend.seen) {
    for (const secret of secrets) expect(text).not.toContain(secret);
    if (/^[[{]/.test(text))
      for (const key of keys(JSON.parse(text)))
        expect(key).not.toMatch(
          /price|amount|minor|total|currency|promo|discount|payment|paid|refund/,
        );
  }
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test("sends a ticket from its page, takes it back and sends it again", async ({
    page,
    request,
  }) => {
    const { event, buyer, friend } = await people(request);
    const bought = await buy(buyer, event.slug, { seats: ["D1", "D2"] });
    const [ticket, kept] = bought.tickets;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signIn(page, person(event, "customer"));
    await page.goto(`/checkout/${bought.booking}/tickets`);
    const dialog = page.getByRole("dialog");
    const card = page.getByRole("listitem", { name: "Main D1", exact: true });
    const send = async (address: string) => {
      await button(page, "Send ticket 1").tap();
      await dialog.getByLabel("Their email address").fill(address);
      await button(page, "Send offer").tap();
    };

    await send(buyer.email);
    await expect(dialog.getByRole("alert")).toHaveText(
      "This is your own address, and you already have this ticket.",
    );
    await button(page, "Go back").tap();
    // Nobody has this address, and the page says just the same.
    await send("nobody-yet@example.test");
    await expect(dialog).toHaveAccessibleName(
      "Waiting for nobody-yet@example.test",
    );
    await fits(page);
    await button(page, "Take offer back").tap();
    await expect(dialog).toHaveCount(0);
    await expect(button(page, "Send ticket 1")).toBeFocused();
    await expect(card.getByText("You took the offer back.")).toBeVisible();

    await send(friend.email);
    await expect(dialog).toHaveAccessibleName(`Waiting for ${friend.email}`);
    await button(page, "Close").tap();
    const waiting = card.getByText(`Waiting for ${friend.email}`);
    await expect(waiting).toBeFocused();
    // Nothing has changed at the door yet.
    await expect(
      card.getByRole("img", { name: /^Admission QR/ }),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: /Main D1/ }).tap();
    await button(page, "Review cancellation").tap();
    await expect(
      page.getByText(`Your offer to ${friend.email} ends too.`),
    ).toBeVisible();
    await button(page, "Go back").tap();

    // They accept while the page is still open, so taking it back is too late.
    const { offers } = (await friend.send("transfers")).body;
    expect(offers).toHaveLength(1);
    await friend.send(`transfers/${offers[0].id}`, { action: "accept" });
    await button(page, "Take offer back for ticket 1").tap();
    await expect(
      card.getByText("It was too late: they have accepted the ticket."),
    ).toBeFocused();
    await expect(card.getByText("Passed on", { exact: true })).toBeVisible();
    await expect(card).toContainText(friend.email);
    await expect(card.getByRole("img")).toHaveCount(0);
    await expect(card.getByRole("link")).toHaveCount(0);
    await expect(page.getByText("You passed this ticket on.")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Download ticket 2" }),
    ).toHaveAttribute("href", `/api/tickets/${kept.id}/download`);
    await fits(page);

    await page.goto("/dashboard/tickets");
    const upcoming = page.getByRole("region", { name: "Upcoming" });
    await expect(upcoming).toContainText("1 ticket: Main D2. 1 passed on.");
    const [held] = (await friend.send("transfers")).body.tickets;
    expect(held).toMatchObject({ id: ticket.id, status: "valid" });
  });
});
