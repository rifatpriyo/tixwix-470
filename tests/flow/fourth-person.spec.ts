import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { apiAs, buy, checkIn, endEvent } from "./api";
import { onlyTheStandIn, person, seed, standIn } from "./support";

// Somebody who has no part in it tries to get at a ticket and its offer, over the
// API and straight at the database's own. The rules are the ones of the real
// migrations, on an embedded database.
test.beforeAll(({ request }) => onlyTheStandIn(request));

test("a fourth person gets nothing out of the API or the database", async ({
  request,
}) => {
  const event = await seed(request);
  const [host, buyer, holder, fourth] = await Promise.all(
    ["host", "customer", "customer_b", "other"].map((role) =>
      apiAs(request, person(event, role)),
    ),
  );
  const bought = await buy(buyer, event.slug, { seats: ["A1", "A2", "A3"] });
  const [passed, offered, kept] = bought.tickets;
  const offer = async (id: string) =>
    (await buyer.send(`tickets/${id}/transfer`, { email: holder.email })).body
      .transfer.id as string;
  const done = await offer(passed.id);
  await holder.send(`transfers/${done}`, { action: "accept" });
  const open = await offer(offered.id);
  const [held] = (await holder.send("transfers")).body.tickets;

  // Nothing tells what exists from what does not.
  fourth.seen.length = 0;
  const nowhere = randomUUID();
  const same = async (paths: string[], data?: object) => {
    const answers = [];
    for (const path of paths) {
      const { status, text } = await fourth.send(path, data);
      answers.push(`${status} ${text}`);
    }
    expect(new Set(answers).size, answers.join("\n")).toBe(1);
    expect(answers[0]).toMatch(/^404 /);
  };
  await same([done, open, nowhere].map((id) => `transfers/${id}`));
  for (const action of ["accept", "decline", "cancel"])
    await same(
      [done, open, nowhere].map((id) => `transfers/${id}`),
      { action },
    );
  const tickets = [passed.id, offered.id, kept.id, nowhere];
  await same(tickets.map((id) => `tickets/${id}/download`));
  await same(
    tickets.map((id) => `tickets/${id}/transfer`),
    { email: fourth.email },
  );
  await same(
    [bought.booking, nowhere].map((id) => `reservations/${id}/tickets`),
  );
  // Claims about oneself in the request count for nothing.
  const claims = {
    action: "accept",
    role: "recipient",
    email: holder.email,
    to_id: person(event, "other").id,
    holder_id: person(event, "other").id,
  };
  expect((await fourth.send(`transfers/${open}`, claims)).status).toBe(404);
  for (const [path, data] of [
    ["transfers/not-an-id", undefined],
    ["transfers/not-an-id", { action: "accept" }],
    [`transfers/${open}`, { action: "steal" }],
    [`transfers/${open}`, {}],
    ["tickets/not-an-id/transfer", { email: fourth.email }],
    [`tickets/${offered.id}/transfer`, { email: ["a@b.test"] }],
    [`tickets/${offered.id}/transfer`, { email: "a@b.test\nBcc: c@d.test" }],
    ["transfers?page=0", undefined],
  ] as const)
    expect((await fourth.send(path, data)).status, path).toBe(422);
  // Only the organizer has a door.
  expect(
    (
      await fourth.send("admission/check-in", {
        event_id: event.event_id,
        session_id: bought.session,
        code: held.code,
      })
    ).status,
  ).toBeGreaterThanOrEqual(403);

  // Around the site, with the key that every browser has.
  const { access_token } = await (
    await request.post(`${standIn}/auth/v1/token?grant_type=password`, {
      headers: { apikey: "sb_publishable_standin" },
      data: person(event, "other"),
    })
  ).json();
  const straight = async (
    path: string,
    data?: object,
    token = access_token,
  ) => {
    const headers = {
      apikey: "sb_publishable_standin",
      ...(token && { Authorization: `Bearer ${token}` }),
    };
    const url = `${standIn}/rest/v1/${path}`;
    const reply = data
      ? await request.post(url, { headers, data })
      : await request.get(url, { headers });
    fourth.seen.push(await reply.text());
    return reply.status();
  };
  for (const [path, data] of [
    ["tickets?select=*", undefined],
    ["ticket_check_ins?select=*", undefined],
    ["ticket_transfers?select=*", undefined],
    ["tickets", { item_id: nowhere, admission_number: 1 }],
    ["rpc/ticket_transfer", { p_id: open }],
    ["rpc/respond_to_transfer", { p_id: open, p_action: "accept" }],
    ["rpc/offer_ticket", { p_ticket: kept.id, p_email: fourth.email }],
    ["rpc/confirmed_email", {}],
    ["rpc/change_schedule_baseline", {}],
    ["rpc/refund_options_baseline", {}],
  ] as const)
    expect(await straight(path, data), path).toBeGreaterThanOrEqual(400);
  // And without any account at all.
  for (const [path, data] of [
    ["rpc/received_tickets", { p_page: 1 }],
    ["rpc/ticket_transfer", { p_id: open }],
    ["rpc/offer_ticket", { p_ticket: kept.id, p_email: fourth.email }],
  ] as const)
    expect(await straight(path, data, ""), path).toBeGreaterThanOrEqual(400);
  for (const path of ["transfers", `transfers/${open}`])
    expect((await request.get(`/api/${path}`)).status()).toBe(401);

  // In all of those answers there is nothing about anybody else.
  const secrets = [
    ...[passed, offered, kept].flatMap(({ code, event_title }) => [
      code,
      event_title,
    ]),
    held.code,
    buyer.email,
    holder.email,
    bought.booking,
  ];
  for (const text of fourth.seen)
    for (const secret of secrets) expect(text).not.toContain(secret);

  // Nothing of it changed anything.
  expect((await holder.send(`transfers/${open}`)).body.transfer.state).toBe(
    "pending",
  );
  expect(
    await checkIn(host, event.event_id, bought.session, held.code),
  ).toMatchObject({ status: "accepted" });
});

test("a second tab, a repeated request and an old link change nothing twice", async ({
  request,
}) => {
  const event = await seed(request);
  const [host, buyer, holder, fourth] = await Promise.all(
    ["host", "customer", "customer_b", "other"].map((role) =>
      apiAs(request, person(event, role)),
    ),
  );
  const bought = await buy(buyer, event.slug, { seats: ["B1"] });
  const [ticket] = bought.tickets;
  const send = (who: typeof buyer, email: string) =>
    who.send(`tickets/${ticket.id}/transfer`, { email });
  // Two tabs send at once: one offer.
  const twice = await Promise.all([
    send(buyer, holder.email),
    send(buyer, holder.email),
  ]);
  expect(twice.map(({ status }) => status)).toEqual([201, 201]);
  const [id, other] = twice.map(({ body }) => body.transfer.id);
  expect(other).toBe(id);
  // Two tabs accept at once: one new code, and both say the same.
  const answers = await Promise.all(
    [1, 2, 3].map(() => holder.send(`transfers/${id}`, { action: "accept" })),
  );
  expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
  const mine = async () => (await holder.send("transfers")).body.tickets;
  const [first] = await mine();
  await holder.send(`transfers/${id}`, { action: "accept" });
  expect((await mine())[0].code).toBe(first.code);

  // It goes on. The link and the code from before are worth nothing now.
  const next = (await send(holder, fourth.email)).body.transfer.id;
  await fourth.send(`transfers/${next}`, { action: "accept" });
  const again = await holder.send(`transfers/${id}`, { action: "accept" });
  expect(again.body.transfer).toMatchObject({
    state: "accepted",
    ticket_id: null,
  });
  expect(again.text).not.toContain(fourth.email);
  expect(await mine()).toEqual([]);
  expect((await holder.send(`tickets/${ticket.id}/download`)).status).toBe(404);
  expect((await send(holder, buyer.email)).status).toBe(404);
  expect((await send(buyer, holder.email)).status).toBe(404);
  const [last] = (await fourth.send("transfers")).body.tickets;
  const door = (code: string) =>
    checkIn(host, event.event_id, bought.session, code);
  for (const { code } of [ticket, first])
    expect(await door(code)).toEqual({
      status: "invalid",
      reason: "transferred",
    });
  expect(await door(last.code)).toMatchObject({ status: "accepted" });
});

test("around the site, guests and payouts are closed to everybody else", async ({
  request,
}) => {
  const event = await seed(request);
  const nowhere = randomUUID();
  const call = async (path: string, role: string | null, data?: object) => {
    const headers: Record<string, string> = {
      apikey: "sb_publishable_standin",
    };
    if (role) {
      const signedIn = await request.post(
        `${standIn}/auth/v1/token?grant_type=password`,
        { headers, data: person(event, role) },
      );
      headers.Authorization = `Bearer ${(await signedIn.json()).access_token}`;
    }
    const url = `${standIn}/rest/v1/${path}`;
    return (
      data
        ? await request.post(url, { headers, data })
        : await request.get(url, { headers })
    ).status();
  };
  const closed: [string, object?][] = [
    ["event_invitations?select=*"],
    ["payouts?select=*"],
    ["payout_rows?select=*"],
    ["rpc/event_guests", { p_event: event.event_id, p_page: 1 }],
    [
      "rpc/invite_guest",
      {
        p_event: event.event_id,
        p_email: person(event, "other").email,
        p_limit: 1,
        p_reply_by: "2099-01-01T00:00:00Z",
      },
    ],
    ["rpc/withdraw_invitation", { p_id: nowhere }],
    ["rpc/respond_to_invitation", { p_id: nowhere, p_action: "accept" }],
    ["rpc/invited", { p_event: event.event_id }],
    ["rpc/open_earnings", {}],
    ["rpc/host_earnings", { p_page: 1 }],
    ["rpc/request_payout", {}],
    ["rpc/settlement_queue", { p_list: "requested", p_page: 1 }],
    [
      "rpc/decide_payout",
      { p_id: nowhere, p_action: "approve", p_words: "Mine" },
    ],
  ];
  for (const role of [null, "other"])
    for (const [path, data] of closed)
      expect(
        await call(path, role, data),
        `${path} as ${role}`,
      ).toBeGreaterThanOrEqual(400);
  for (const path of ["rpc/my_invitation", "rpc/platform_fee_percent"])
    expect(
      await call(path, null, path.endsWith("n") ? { p_event: nowhere } : {}),
      path,
    ).toBeGreaterThanOrEqual(400);
});

test("somebody who was not there cannot review, hide or learn anything", async ({
  request,
}) => {
  const event = await seed(request);
  const [host, visitor, fourth, admin] = await Promise.all(
    ["host", "customer", "other", "admin"].map((role) =>
      apiAs(request, person(event, role)),
    ),
  );
  const bought = await buy(visitor, event.slug, { seats: ["A1"] });
  await checkIn(host, event.event_id, bought.session, bought.tickets[0].code);
  await endEvent(request, event.event_id);
  const { review } = (
    await visitor.send("me/reviews", {
      event_id: event.event_id,
      stars: 2,
      body: "Too hot.",
    })
  ).body;

  fourth.seen.length = 0;
  // An event they were not at looks like one that does not exist.
  const answers = [];
  for (const event_id of [event.event_id, randomUUID()]) {
    const { status, text } = await fourth.send("me/reviews", {
      event_id,
      stars: 1,
      // Claims about oneself count for nothing.
      author_id: person(event, "customer").id,
      ticket_id: bought.tickets[0].id,
    });
    answers.push(`${status} ${text}`);
  }
  expect(answers[0]).toMatch(/^409 /);
  expect(answers[1]).toBe(answers[0]);
  expect((await fourth.send("me/reviews")).body.visits).toEqual([]);
  // Neither a stranger nor the host has the administrator's list.
  const decision = { version: 1, action: "hide", note: "I do not like it." };
  for (const who of [fourth, host, visitor]) {
    for (const list of ["waiting", "hidden"])
      expect((await who.send(`admin/reviews?list=${list}`)).status).toBe(403);
    expect(
      (await who.send(`admin/reviews/${review.id}`, decision)).status,
    ).toBe(403);
  }
  for (const path of ["me/reviews", "admin/reviews"])
    expect((await request.get(`/api/${path}`)).status()).toBe(401);

  // Around the site, with the key that every browser has.
  const tokenOf = async (role: string) =>
    (
      await (
        await request.post(`${standIn}/auth/v1/token?grant_type=password`, {
          headers: { apikey: "sb_publishable_standin" },
          data: person(event, role),
        })
      ).json()
    ).access_token as string;
  const straight = async (path: string, token: string, data?: object) => {
    const headers = {
      apikey: "sb_publishable_standin",
      ...(token && { Authorization: `Bearer ${token}` }),
    };
    const url = `${standIn}/rest/v1/${path}`;
    const reply = data
      ? await request.post(url, { headers, data })
      : await request.get(url, { headers });
    fourth.seen.push(await reply.text());
    return reply.status();
  };
  for (const token of ["", await tokenOf("other"), await tokenOf("host")]) {
    for (const [path, data] of [
      ["ratings?select=*", undefined],
      ["rating_reports?select=*", undefined],
      ["rating_decisions?select=*", undefined],
      ["ratings", { event_id: event.event_id, stars: 5 }],
      ["rpc/rating_queue", { p_list: "waiting", p_page: 1 }],
      [
        "rpc/decide_rating",
        { p_id: review.id, p_version: 1, p_action: "hide", p_note: "x" },
      ],
      ["rpc/save_rating", { p_event: event.event_id, p_stars: 1, p_body: "" }],
      ["rpc/visits", { p_user: person(event, "customer").id }],
      ["rpc/rating_case", {}],
      ["rpc/own_rating", {}],
    ] as const)
      expect(await straight(path, token, data), path).toBeGreaterThanOrEqual(
        400,
      );
  }
  expect(await straight("rpc/my_visits", "", { p_page: 1 })).toBeGreaterThan(
    399,
  );
  expect(
    await straight("rpc/report_rating", "", {
      p_id: review.id,
      p_reason: "spam",
      p_note: "",
    }),
  ).toBeGreaterThan(399);

  for (const text of fourth.seen)
    for (const secret of [
      bought.booking,
      visitor.email,
      person(event, "customer").id,
      "Too hot.",
    ])
      expect(text).not.toContain(secret);
  // It is all as it was, and nobody has anything to decide.
  const { ratings } = (await fourth.send(`events/${event.slug}/reviews`)).body;
  expect(ratings).toMatchObject({ count: 1, average: 2 });
  const { cases } = (await admin.send("admin/reviews")).body;
  expect(cases.map(({ id }: { id: string }) => id)).not.toContain(review.id);
});
