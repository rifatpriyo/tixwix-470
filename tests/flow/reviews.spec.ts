import { expect, test, type APIRequestContext } from "@playwright/test";
import type { RatingCase, Visit } from "../../src/lib/ratings";
import { apiAs, buy, checkIn, endEvent, type Person } from "./api";
import { onlyTheStandIn, person, seed } from "./support";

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
