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
  return { email, seen, send };
}
export type Person = Awaited<ReturnType<typeof apiAs>>;

/** Books and pays through the site's own steps, and answers with the tickets. */
export async function buy(
  person: Person,
  slug: string,
  {
    seats = [],
    tickets = 0,
    promo,
  }: { seats?: string[]; tickets?: number; promo?: string },
) {
  const ok = async (path: string, data?: object) => {
    const { status, text, body } = await person.send(path, data);
    expect(status, `${path}: ${text}`).toBeLessThan(300);
    return body;
  };
  const { event } = await ok(`events/${slug}`);
  const [session] = [...event.sessions].sort(
    (a: { starts_at: string }, b: { starts_at: string }) =>
      a.starts_at.localeCompare(b.starts_at),
  );
  const hall: Inventory = await ok(`sessions/${session.id}/availability`);
  let { reservation }: { reservation: Reservation } = await ok("reservations", {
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
  const path = `reservations/${reservation.id}`;
  if (promo) ({ reservation } = await ok(`${path}/promo`, { code: promo }));
  const { attempt } = await ok(`${path}/payment-attempts`, {
    idempotency_key: randomUUID(),
    quote_version: reservation.quote_version,
    refund_policy_id: reservation.refund_policy!.id,
  });
  await ok(`${path}/payment-attempts/${attempt.id}/demo`, {
    outcome: "succeeded",
  });
  const found: { tickets: Ticket[] } = await ok(`${path}/tickets`);
  return {
    booking: reservation.id,
    session: session.id as string,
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

/** The same work that npm run worker:post-purchase does for notices. */
export async function deliverNotices(request: APIRequestContext) {
  const reply = await request.post(`${standIn}/rest/v1/rpc/deliver_notices`, {
    headers: { apikey: "sb_secret_standin" },
    data: { p_limit: 50 },
  });
  expect(reply.ok()).toBe(true);
}
