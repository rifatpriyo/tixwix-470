import { expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { CheckInResult, Ticket } from "../../src/lib/checkout";
import type { Inventory, Reservation } from "../../src/lib/reservations";
import type { TestUser } from "../support/event-users";
import { standIn } from "./support";

/** One person who uses the site's API without a browser, as an app would. */
export async function apiAs(
  request: APIRequestContext,
  { email, password }: TestUser,
) {
  const signedIn = await request.post(
    `${standIn}/auth/v1/token?grant_type=password`,
    {
      headers: { apikey: "sb_publishable_standin" },
      data: { email, password },
    },
  );
  const { access_token } = await signedIn.json();
  const headers = { Authorization: `Bearer ${access_token}` };
  /** Everything the site answered to this person. */
  const seen: string[] = [];
  const send = async (path: string, data?: object) => {
    const reply = data
      ? await request.post(`/api/${path}`, { headers, data })
      : await request.get(`/api/${path}`, { headers });
    const text = await reply.text();
    seen.push(text);
    return {
      status: reply.status(),
      text,
      headers: reply.headers(),
      body: reply.headers()["content-type"]?.includes("json")
        ? JSON.parse(text)
        : null,
    };
  };
  /** Asks the database itself, past the site. */
  const rpc = async (fn: string, data: object) => {
    const reply = await request.post(`${standIn}/rest/v1/rpc/${fn}`, {
      headers: { ...headers, apikey: "sb_publishable_standin" },
      data,
    });
    expect(reply.status(), await reply.text()).toBe(200);
    return reply.json();
  };
  return { email, seen, send, rpc };
}
export type Person = Awaited<ReturnType<typeof apiAs>>;

const accepted = async (person: Person, path: string, data?: object) => {
  const { status, text, body } = await person.send(path, data);
  expect(status, `${path}: ${text}`).toBeLessThan(300);
  return body;
};
type Order = { seats?: string[]; tickets?: number };
/** Holds seats and tickets of an event's first session. */
export async function reserve(
  person: Person,
  slug: string,
  { seats = [], tickets = 0 }: Order,
): Promise<Reservation> {
  const ok = accepted.bind(null, person);
  const { event } = await ok(`events/${slug}`);
  const [session] = [...event.sessions].sort(
    (a: { starts_at: string }, b: { starts_at: string }) =>
      a.starts_at.localeCompare(b.starts_at),
  );
  const hall: Inventory = await ok(`sessions/${session.id}/availability`);
  const { reservation } = await ok("reservations", {
    session_id: session.id,
    idempotency_key: randomUUID(),
    seat_ids: seats.map(
      (name) => hall.seats.find(({ label }) => label === name)!.id,
    ),
    general_admission: tickets
      ? [
          {
            category_id: hall.categories.find(
              ({ kind }) => kind === "general_admission",
            )!.id,
            quantity: tickets,
          },
        ]
      : [],
  });
  return reservation;
}
/** Books and pays through the site's own steps, and answers with the tickets. */
export async function buy(
  person: Person,
  slug: string,
  { promo, ...order }: Order & { promo?: string },
) {
  const ok = accepted.bind(null, person);
  let reservation = await reserve(person, slug, order);
  const path = `reservations/${reservation.id}`;
  if (promo) ({ reservation } = await ok(`${path}/promo`, { code: promo }));
  const { attempt } = await ok(`${path}/payment-attempts`, {
    idempotency_key: randomUUID(),
    quote_version: reservation.quote_version,
    refund_policy_id: reservation.refund_policy!.id,
  });
  await ok(`${path}/payment-attempts/${attempt.id}/pay`, {
    method: "card_4242",
  });
  const found: { tickets: Ticket[] } = await ok(`${path}/tickets`);
  return {
    booking: reservation.id,
    session: reservation.session_id,
    attempt: attempt.id as string,
    tickets: found.tickets,
  };
}

/** What the door says to a code. */
export async function checkIn(
  host: Person,
  event_id: string,
  session_id: string,
  code: string,
): Promise<CheckInResult> {
  const { body } = await host.send("admission/check-in", {
    event_id,
    session_id,
    code,
  });
  return body.result;
}

/** Lets an event be over. Only the stand-in can do this. */
export async function endEvent(request: APIRequestContext, event_id: string) {
  const reply = await request.post(`${standIn}/stand-in/end-event`, {
    data: { event_id },
  });
  expect(reply.status(), await reply.text()).toBe(204);
}

/** The same work that npm run worker:post-purchase does for notices, again and
    again as there. One round takes the oldest ones, and those can all be from
    other tests. */
export async function deliverNotices(request: APIRequestContext) {
  await expect(async () => {
    const reply = await request.post(`${standIn}/rest/v1/rpc/deliver_notices`, {
      headers: { apikey: "sb_secret_standin" },
      data: { p_limit: 100 },
    });
    expect(reply.ok()).toBe(true);
    const done: Record<string, number> = await reply.json();
    expect(Object.values(done).reduce((sum, count) => sum + count, 0)).toBe(0);
  }).toPass({ intervals: [0], timeout: 20_000 });
}

/** A promo code for an event, as its host makes one. */
export async function addPromo(
  host: Person,
  event_id: string,
  code: string,
  percent: number,
) {
  const now = Date.now();
  const { status, text } = await host.send(`manage/events/${event_id}/promos`, {
    id: null,
    version: null,
    campaign: {
      code,
      kind: "percent",
      value: percent,
      starts_at: new Date(now - 60_000).toISOString(),
      ends_at: new Date(now + 3_600_000).toISOString(),
      minimum_subtotal_minor: 0,
      usage_limit: null,
      per_customer_limit: null,
      enabled: true,
    },
  });
  expect(status, text).toBe(201);
}

/** Asks for the money back for one ticket. The site settles it at once. One that
    stays open is asked for past the site, as if settling had failed. Answers with
    the amount. */
export async function refund(
  buyer: Person,
  booking: string,
  ticket: string,
  outcome: "succeeded" | "open" = "succeeded",
): Promise<number> {
  const path = `reservations/${booking}/care`;
  const { care } = (await buyer.send(path)).body;
  const option = care.options.find(({ id }: { id: string }) => id === ticket);
  const change = care.schedule?.id ?? null;
  if (outcome === "open")
    await buyer.rpc("request_refund", {
      p_booking: booking,
      p_key: randomUUID(),
      p_tickets: [ticket],
      p_mode: care.mode,
      p_amount: option.refund_minor,
      p_change: change,
    });
  else {
    const asked = await buyer.send(path, {
      action: "refund",
      idempotency_key: randomUUID(),
      ticket_ids: [ticket],
      mode: care.mode,
      change_id: change,
      amount_minor: option.refund_minor,
    });
    expect(asked.status, asked.text).toBeLessThan(300);
    expect(asked.body.refund.state).toBe("succeeded");
  }
  return option.refund_minor;
}

/** Gives a host an account and requests everything that can be paid. */
export async function requestPayout(host: Person) {
  await accepted(host, "host/payout-account", {
    kind: "bank",
    holder: "Main Hall",
    provider: "City Bank",
    last4: "4821",
  });
  const { earnings } = await accepted(host, "host/earnings");
  return host.send("host/payouts", {
    amount_minor: earnings.parts.payable.amount_minor,
  });
}

/** Makes somebody an approved host: they apply, and an administrator agrees. */
export async function approveHost(
  request: APIRequestContext,
  applicant: TestUser,
  admin: TestUser,
) {
  const call = async (who: TestUser, fn: string, data: object) => {
    const headers = { apikey: "sb_publishable_standin" };
    const signedIn = await request.post(
      `${standIn}/auth/v1/token?grant_type=password`,
      { headers, data: { email: who.email, password: who.password } },
    );
    const { access_token } = await signedIn.json();
    const reply = await request.post(`${standIn}/rest/v1/rpc/${fn}`, {
      headers: { ...headers, Authorization: `Bearer ${access_token}` },
      data,
    });
    expect(reply.status(), await reply.text()).toBe(200);
    return reply.json();
  };
  const { id } = await call(applicant, "submit_host_application", {
    p_organizer_name: "Another Hall",
    p_contact_email: "another@example.test",
    p_contact_phone: "+8801712345679",
    p_description: "Another organizer, with nothing to do with the first one.",
  });
  await call(admin, "review_host_application", {
    p_application_id: id,
    p_decision: "approved",
    p_feedback: null,
  });
}
