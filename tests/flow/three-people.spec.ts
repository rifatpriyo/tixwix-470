import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { Ticket } from "../../src/lib/checkout";
import { apiAs, buy, checkIn, deliverNotices } from "./api";
import {
  another,
  button,
  fits,
  onlyTheStandIn,
  person,
  scan,
  seed,
} from "./support";

// What happens to a ticket that changed hands, seen by everybody it concerns: the
// buyer, the holder and the host, each in a browser of their own.
test.beforeAll(({ request }) => onlyTheStandIn(request));
test.beforeEach(() => test.slow());

const roles = { host: "host", buyer: "customer", friend: "customer_b" };
type Role = keyof typeof roles;

async function threePeople(
  browser: Browser,
  request: Parameters<typeof seed>[0],
) {
  const event = await seed(request);
  const each = async <T>(make: (role: Role) => Promise<T>) =>
    Object.fromEntries(
      await Promise.all(
        (Object.keys(roles) as Role[]).map(async (role) => [
          role,
          await make(role),
        ]),
      ),
    ) as Record<Role, T>;
  const api = await each((role) => apiAs(request, person(event, roles[role])));
  const page = await each((role) =>
    another(browser, person(event, roles[role]), { reducedMotion: "reduce" }),
  );
  /** Offers a ticket of the buyer to the friend, and answers with its page. */
  const offer = async ({ id }: Ticket, from: Role = "buyer") => {
    const to = from === "buyer" ? "friend" : "buyer";
    const { status, body, text } = await api[from].send(
      `tickets/${id}/transfer`,
      { email: api[to].email },
    );
    expect(status, text).toBe(201);
    return `/transfers/${body.transfer.id}`;
  };
  const give = async (ticket: Ticket, from: Role = "buyer") => {
    const path = await offer(ticket, from);
    const to = from === "buyer" ? "friend" : "buyer";
    const { body } = await api[to].send(path.slice(1), { action: "accept" });
    expect(body.transfer.state).toBe("accepted");
  };
  return { event, api, page, offer, give };
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const card = (page: Page, name: string) =>
  page.getByRole("listitem", { name, exact: true });
/** The code on the ticket itself, read as a scanner would. */
async function codeOn(page: Page, name: string) {
  await card(page, name)
    .getByRole("button", { name: /Show at the door/ })
    .click();
  const code = await scan(page.getByTestId("door-code"));
  await page.keyboard.press("Escape");
  expect(code).toMatch(/^[0-9A-F]{32}$/);
  return code!;
}

/** The host's page for one session of the event, up to the question. */
async function review(
  page: Page,
  event: string,
  reason: string,
  newStart?: string,
  /** How the session is listed. The first one, if left out. */
  session?: RegExp,
) {
  await page.goto(`/host/events/${event}/operations`);
  if (newStart)
    await page
      .getByRole("combobox", { name: "Action", exact: true })
      .selectOption("reschedule");
  const scope = page.getByLabel("Scope (Asia/Dhaka)");
  await scope.selectOption(
    session
      ? await scope
          .locator("option", { hasText: session })
          .getAttribute("value")
      : { index: 1 },
  );
  if (newStart) await page.getByLabel("New start (Asia/Dhaka)").fill(newStart);
  await page.getByLabel("Reason shown to affected customers").fill(reason);
  await button(page, "Review change").click();
}

test("the old code is refused at the door, and the new one lets its holder in", async ({
  browser,
  request,
}) => {
  const { event, api, page } = await threePeople(browser, request);
  const { host, buyer, friend } = page;
  const bought = await buy(api.buyer, event.slug, { seats: ["A1", "A2"] });
  await buyer.goto(`/checkout/${bought.booking}/tickets`);
  const old = await codeOn(buyer, "Main A1");
  await button(buyer, "Send ticket 1").click();
  const dialog = buyer.getByRole("dialog");
  await dialog.getByLabel("Their email address").fill(api.friend.email);
  await button(buyer, "Send offer").click();
  await expect(dialog).toHaveAccessibleName(`Waiting for ${api.friend.email}`);

  await friend.goto("/dashboard");
  await friend.getByRole("link", { name: /^See the offer/ }).click();
  await button(friend, "Accept ticket").click();
  await expect(title(friend)).toHaveText("The ticket is yours");
  await friend.getByRole("link", { name: "Show my ticket" }).click();
  const fresh = await codeOn(friend, "Main A1");
  expect(fresh).not.toBe(old);

  await host.goto(`/check-in?event=${event.event_id}`);
  const answer = host.locator("[data-tone]");
  const check = async (code: string) => {
    await host.getByLabel("Ticket code").fill(code);
    await button(host, "Check in").click();
  };
  await check(old);
  await expect(answer).toHaveAttribute("data-tone", "stop");
  await expect(answer).toContainText("This ticket was passed on.");
  await expect(answer).toContainText(
    "Its new holder has a new code. This one stopped working.",
  );
  await host.keyboard.press("Enter");
  await check(fresh);
  await expect(answer).toHaveAttribute("data-tone", "pass");
  await expect(answer).toContainText("Main A1");
  await expect(answer).toHaveCount(0);
  await expect(
    host
      .getByRole("complementary", { name: "This device" })
      .getByRole("listitem"),
  ).toHaveText([/Let in/, /Passed on/]);
});

test("only the organizer's cancellation lets the buyer refund a ticket that was passed on", async ({
  browser,
  request,
}) => {
  const { event, api, page, give } = await threePeople(browser, request);
  const { host, buyer, friend } = page;
  const bought = await buy(api.buyer, event.slug, { seats: ["B1", "B2"] });
  const [passed, kept] = bought.tickets;
  await give(passed);
  const booking = `/checkout/${bought.booking}/tickets`;
  await buyer.goto(booking);
  const box = buyer.getByRole("checkbox", { name: /Main B1/ });
  await expect(box).toBeDisabled();
  await expect(buyer.getByText("You passed this ticket on.")).toBeVisible();
  // Nor by asking the API for it.
  const care = `reservations/${bought.booking}/care`;
  const now = (await api.buyer.send(care)).body.care;
  const [, mine] = now.options;
  expect(mine).toMatchObject({ id: kept.id, eligible: true });
  const refused = await api.buyer.send(care, {
    action: "refund",
    idempotency_key: randomUUID(),
    ticket_ids: [passed.id],
    mode: now.mode,
    // What the other ticket would bring, so that only its holder is in the way.
    amount_minor: mine.refund_minor,
    change_id: null,
  });
  expect(refused.status, refused.text).toBe(409);
  expect((await api.buyer.send(care)).body.care.refunds).toEqual([]);

  const reason = "The hall lost its power. We are sorry.";
  await review(host, event.event_id, reason);
  const question = host.getByRole("region", {
    name: "Cancel for these customers?",
  });
  await expect(question).toContainText("2 unused tickets stop working");
  await expect(question).toContainText(
    "The people who bought them can ask for all their money back.",
  );
  await button(host, "Confirm cancellation").click();
  await expect(host.getByText(/^Canceled\. Customers can/)).toBeFocused();
  await deliverNotices(request);

  await friend.goto(`/tickets/${passed.id}`);
  const notice = friend.locator("[data-slot=notice]");
  await expect(notice).toContainText("Session canceled");
  await expect(notice).toContainText(
    "The person who bought it gets the money back.",
  );
  await expect(friend.getByRole("img", { name: /QR/ })).toHaveCount(0);
  await expect(friend.getByRole("main")).not.toContainText(/BDT/);
  await notice.getByRole("link", { name: "Notifications" }).click();
  await expect(friend.getByText(reason)).toBeVisible();

  await buyer.goto(booking);
  await expect(
    buyer.getByText("That includes Main B1, which you passed on."),
  ).toBeVisible();
  await box.check();
  await buyer.getByRole("checkbox", { name: /Main B2/ }).check();
  await button(buyer, "Review cancellation").click();
  await expect(
    buyer.getByText("Organizer cancellation · 2 selected · BDT 1,000 refund"),
  ).toBeVisible();
  await button(buyer, "Confirm cancellation").click();
  await button(buyer, "Simulate success").click();
  await expect(buyer.getByText("The refund went through.")).toBeVisible();
  await fits(buyer);
});

test("a moved session asks the buyer about their own ticket and nobody else", async ({
  browser,
  request,
}) => {
  const { event, api, page, give } = await threePeople(browser, request);
  const { host, buyer, friend } = page;
  const bought = await buy(api.buyer, event.slug, {
    seats: ["C1", "C2", "C3"],
  });
  const [own, kept, back] = bought.tickets;
  await give(kept);
  await give(back);
  await friend.goto(`/tickets/${kept.id}`);
  const before = await codeOn(friend, "Main C2");

  await review(
    host,
    event.event_id,
    "The hall is being repaired.",
    "2099-12-23T19:30",
  );
  const question = host.getByRole("region", { name: "Move these customers?" });
  await expect(question).toContainText("1 unused ticket is put on hold");
  await expect(question).toContainText(
    "2 unused tickets that the buyer passed on go along to the new time without a question",
  );
  await button(host, "Confirm reschedule").click();
  await expect(host.getByText(/^Rescheduled\./)).toBeFocused();

  // The holder has nothing to do.
  await friend.reload();
  await expect(friend.getByRole("main")).toContainText("23 Dec 2099, 19:30");
  await expect(friend.getByText("On hold")).toHaveCount(0);
  await expect(button(friend, "Accept revised session")).toHaveCount(0);
  const after = await codeOn(friend, "Main C2");
  expect(after).not.toBe(before);

  // The buyer answers for one ticket.
  await buyer.goto(`/checkout/${bought.booking}/tickets`);
  await expect(
    buyer.getByText(
      "Your answer is about Main C1 only. You passed on Main C2 and Main C3, and those tickets have moved to the new date already.",
    ),
  ).toBeVisible();
  await button(buyer, "Decline and review refund").click();
  await expect(
    buyer.getByRole("heading", {
      name: "Decline the new date and refund 1 ticket?",
    }),
  ).toBeVisible();
  await expect(
    buyer.getByText("Declined reschedule · 1 selected · BDT 500 refund"),
  ).toBeVisible();
  await button(buyer, "Confirm decline and refund").click();
  await button(buyer, "Simulate success").click();
  await expect(buyer.getByText("The refund went through.")).toBeVisible();
  await expect(card(buyer, "Main C1")).toContainText("Canceled");
  await expect(card(buyer, "Main C2")).toContainText("Passed on");
  expect(own.status).toBe("valid");

  // The no was not about the holder's ticket.
  const door = (code: string) =>
    checkIn(api.host, event.event_id, bought.session, code);
  expect(await door(before)).toMatchObject({ status: "invalid" });
  expect(await door(after)).toMatchObject({ status: "accepted" });

  // One that comes back follows the answer that the buyer gave, and says so.
  await give(back, "friend");
  await buyer.reload();
  const returned = card(buyer, "Main C3");
  await expect(returned).toContainText("On hold");
  await expect(returned).toContainText(
    "You said no to the new date, and that counts for this ticket too.",
  );
  await buyer.getByRole("checkbox", { name: /Main C3/ }).check();
  await button(buyer, "Review cancellation").click();
  await expect(buyer.getByText(/1 selected · BDT 500 refund/)).toBeVisible();
  await buyer.goto("/dashboard/tickets");
  await expect(
    buyer.getByText("Your tickets are on hold until you choose what to do."),
  ).toBeVisible();
});

test("an old answer about a date is gone with the last ticket", async ({
  browser,
  request,
}) => {
  const { event, api, page, give } = await threePeople(browser, request);
  const { buyer, host } = page;
  const bought = await buy(api.buyer, event.slug, { seats: ["C5"] });
  const move = async (start: string, session?: RegExp) => {
    await review(
      host,
      event.event_id,
      "The hall is being repaired.",
      start,
      session,
    );
    await button(host, "Confirm reschedule").click();
    await expect(host.getByText(/^Rescheduled\./)).toBeFocused();
  };
  await move("2099-12-23T19:30");
  await buyer.goto(`/checkout/${bought.booking}/tickets`);
  await button(buyer, "Accept revised session").click();
  await expect(buyer.getByText("You accepted the new date")).toBeVisible();
  await give(bought.tickets[0]);
  await move("2099-12-26T18:00", /23 Dec 2099, 19:30/);
  await buyer.reload();
  await expect(card(buyer, "Main C5")).toContainText("Passed on");
  await expect(buyer.getByRole("main")).toContainText("26 Dec 2099, 18:00");
  await expect(buyer.getByRole("main")).not.toContainText("23 Dec 2099");
  await expect(buyer.getByText("You accepted the new date")).toHaveCount(0);
});

test("says that it is too late when the ticket was used or refunded meanwhile", async ({
  browser,
  request,
}) => {
  const { event, api, page, offer } = await threePeople(browser, request);
  const { buyer, friend } = page;
  const bought = await buy(api.buyer, event.slug, { seats: ["D1", "D2"] });
  const [used, refunded] = bought.tickets;
  const second = await friend.context().newPage();
  const open = [
    [friend, await offer(used)],
    [second, await offer(refunded)],
  ] as const;
  for (const [tab, path] of open) {
    await tab.goto(path);
    await expect(button(tab, "Accept ticket")).toBeVisible();
  }

  expect(
    await checkIn(api.host, event.event_id, bought.session, used.code),
  ).toMatchObject({ status: "accepted" });
  await buyer.goto(`/checkout/${bought.booking}/tickets`);
  await buyer.getByRole("checkbox", { name: /Main D2/ }).check();
  await button(buyer, "Review cancellation").click();
  await expect(
    buyer.getByText(`Your offer to ${api.friend.email} ends too.`),
  ).toBeVisible();
  await button(buyer, "Confirm cancellation").click();
  await expect(button(buyer, "Simulate success")).toBeVisible();

  for (const [tab] of open) {
    await button(tab, "Accept ticket").click();
    await expect(title(tab)).toHaveText(
      "This ticket can no longer change hands",
    );
    await expect(title(tab)).toBeFocused();
    await expect(tab.getByText("Your answer came too late.")).toBeVisible();
    await expect(button(tab, "Accept ticket")).toHaveCount(0);
    await expect(tab.getByRole("link", { name: "Show my ticket" })).toHaveCount(
      0,
    );
    await expect(tab.getByRole("main").getByRole("alert")).toHaveCount(0);
    await expect(tab.locator(".ticket-out")).toHaveCount(0);
  }
  expect((await api.friend.send("transfers")).body).toMatchObject({
    offers: [],
    tickets: [],
  });
});
