import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { expect } from "vitest";

// One embedded PostgreSQL with everything a finished event needs: hosts, buyers,
// payments, refunds, tickets that change hands and a door. A scaffold stands in
// for Supabase Auth, and there is one connection: races are in tests/native.

export const migrations = readdirSync("supabase/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort();
const names = {
  host: "Demo Host",
  rival: "Rival Host",
  admin: "Admin",
  nusrat: "Nusrat Jahan",
  arif: "Arif Hossain",
  bela: "Bela Roy",
  stranger: "Somebody Else",
};
export type Person = keyof typeof names;
export const people = names;
export const address = (person: Person) => `${person}@example.test`;
export const code = (code: string) => expect.objectContaining({ code });

export type Show = {
  id: string;
  title: string;
  /** In the order they were asked for. */
  sessions: string[];
  categories: string[];
};
export type Booking = {
  id: string;
  quote_version: number;
  refund_policy: { id: string };
};
export type WorldTicket = {
  id: string;
  label: string;
  admission_number: number;
  code: string;
  status: string;
};
export type Bought = { id: string; tickets: WorldTicket[] };
type Order = {
  /** Which session of the show, counted from 0. */
  session?: number;
  seats?: string[];
  /** How many of which ticket type, counted from 0. */
  tickets?: [category: number, quantity: number][];
  promo?: string;
  /** When it was paid. Now, if left out. */
  at?: string;
};
type Refund = { id: string; amount_minor: number; state: string };

export async function openWorld(upTo = migrations.at(-1)!) {
  const db = new PGlite();
  await db.exec(readFileSync("tests/support/reservation-fixture.sql", "utf8"));
  const apply = (file: string) =>
    db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const file of migrations) if (file <= upTo) await apply(file);
  const all = async <T>(sql: string, values: unknown[] = []) =>
    (await db.query<T>(sql, values)).rows;

  const id = {} as Record<Person, string>;
  for (const [person, display_name] of Object.entries(names)) {
    id[person as Person] = randomUUID();
    await db.query(
      "insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values($1,$2,$3,now())",
      [id[person as Person], address(person as Person), { display_name }],
    );
  }
  await db.query(
    "insert into public.user_roles(user_id,role) values($1,'admin'),($2,'host'),($3,'host')",
    [id.admin, id.host, id.rival],
  );
  // The approval of hosts and events has its own tests.
  const approve = async (user: string) => {
    const [application] = await all<{ id: string }>(
      "insert into public.host_applications(applicant_id,organizer_name,contact_email,contact_phone,description,status,reviewed_at) values($1,'Organizer','host@example.com','+8801712345678','We organize community concerts and cultural events.','approved',now()) returning id",
      [user],
    );
    await db.query(
      "insert into public.host_profiles(user_id,application_id,organizer_name,contact_email,contact_phone,description) values($1,$2,'Organizer','host@example.com','+8801712345678','Community events')",
      [user, application.id],
    );
  };
  for (const host of [id.host, id.rival]) await approve(host);

  const as = <T>(
    user: string | null,
    sql: string,
    values: unknown[] = [],
    role = user ? "authenticated" : "anon",
  ) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user ?? "",
      ]);
      return (await tx.query<T>(sql, values)).rows;
    });
  const call = async <T>(
    user: string | null,
    name: string,
    values: unknown[],
    role?: string,
  ) =>
    (
      await as<{ result: T }>(
        user,
        `select to_jsonb(public.${name}(${values.map((_, i) => `$${i + 1}`)})) result`,
        values,
        role,
      )
    )[0].result;
  const service = <T>(name: string, values: unknown[]) =>
    call<T>(null, name, values, "service_role");

  /** A published event. Its first session is in 2099 when nothing else is said. */
  async function show({
    title = `Night ${randomUUID().slice(0, 8)}`,
    host = id.host,
    sessions = [["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"]],
    tickets = [["Standing", 50000, 100]],
  }: {
    title?: string;
    host?: string;
    sessions?: [starts: string, ends: string | null][];
    tickets?: [name: string, price: number, capacity: number][];
  } = {}): Promise<Show> {
    const [event] = await all<{ id: string }>(
      "insert into public.events(host_id,title,category,organizer_name,status) values($1,$2,'concert','Organizer','published') returning id",
      [host, title],
    );
    const made: Show = { id: event.id, title, sessions: [], categories: [] };
    for (const [starts, ends] of sessions)
      made.sessions.push(
        (
          await all<{ id: string }>(
            "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,$2,$3) returning id",
            [event.id, starts, ends],
          )
        )[0].id,
      );
    for (const [place, [name, price, capacity]] of tickets.entries())
      made.categories.push(
        (
          await all<{ id: string }>(
            "insert into public.event_ticket_categories(event_id,name,price_minor,capacity,position) values($1,$2,$3,$4,$5) returning id",
            [event.id, name, price, capacity, place],
          )
        )[0].id,
      );
    return made;
  }

  const hold = (
    user: string,
    event: Show,
    { session = 0, seats = [], tickets = [] }: Order,
  ) =>
    call<Booking>(user, "create_reservation", [
      event.sessions[session],
      randomUUID(),
      seats,
      JSON.stringify(
        tickets.map(([category, quantity]) => ({
          category_id: event.categories[category],
          quantity,
        })),
      ),
    ]);
  const ticketsOf = (user: string, booking: { id: string }) =>
    call<WorldTicket[]>(user, "booking_tickets", [booking.id]);
  async function buy(user: string, event: Show, order: Order): Promise<Bought> {
    let booking = await hold(user, event, order);
    if (order.promo)
      booking = await call<Booking>(user, "apply_checkout_promo", [
        booking.id,
        order.promo,
      ]);
    const attempt = await call<{ id: string; amount_minor: number }>(
      user,
      "begin_demo_payment",
      [
        booking.id,
        randomUUID(),
        booking.quote_version,
        booking.refund_policy.id,
      ],
    );
    await service("record_demo_callback", [
      randomUUID(),
      attempt.id,
      booking.id,
      attempt.amount_minor,
      "BDT",
      "succeeded",
    ]);
    if (order.at)
      await all("update public.bookings set confirmed_at=$2 where id=$1", [
        booking.id,
        order.at,
      ]);
    const tickets = await ticketsOf(user, booking);
    return {
      id: booking.id,
      tickets: tickets.sort((a, b) => a.admission_number - b.admission_number),
    };
  }
  const promo = (
    event: Show,
    kind: "fixed" | "percent",
    value: number,
    name = "SAVE",
  ) =>
    all(
      "insert into public.promo_campaigns(event_id,code,kind,value,starts_at,ends_at,minimum_subtotal_minor,enabled) values($1,$2,$3,$4,now()-interval '1 day',now()+interval '1 day',0,true)",
      [event.id, name, kind, value],
    );

  type Care = {
    mode: string;
    schedule: { id: string } | null;
    options: {
      id: string;
      paid_minor: number;
      refund_minor: number;
      eligible: boolean;
    }[];
  };
  const care = (user: string, booking: { id: string }) =>
    call<Care>(user, "booking_care", [booking.id]);
  /** Asks for the money back, for some tickets or for all that can be paid back. */
  async function refund(
    user: string,
    booking: { id: string },
    tickets?: { id: string }[],
  ) {
    const quote = await care(user, booking);
    const chosen = quote.options.filter((option) =>
      tickets ? tickets.some(({ id }) => id === option.id) : option.eligible,
    );
    return call<Refund>(user, "request_refund", [
      booking.id,
      randomUUID(),
      chosen.map((option) => option.id),
      quote.mode,
      chosen.reduce((sum, option) => sum + option.refund_minor, 0),
      quote.schedule?.id ?? null,
    ]);
  }
  /** What the payment service answers, and when it did. */
  async function settle(
    refund: Refund,
    outcome: "succeeded" | "failed" | "uncertain",
    at?: string,
  ) {
    await service("record_refund_callback", [
      randomUUID(),
      refund.id,
      refund.amount_minor,
      "BDT",
      outcome,
    ]);
    if (at)
      await all(
        "update private.refund_history set created_at=$2 where refund_id=$1 and state=$3",
        [refund.id, at, outcome],
      );
  }

  /** Moves a session, or cancels it when there is no new start. */
  async function change(event: Show, session: number, start: string | null) {
    const { sessions } = await call<{
      sessions: {
        id: string;
        starts_at: string;
        ends_at: string | null;
        revision: number;
      }[];
    }>(id.host, "event_operations", [event.id]);
    const { starts_at, ends_at, revision } = sessions.find(
      (s) => s.id === event.sessions[session],
    )!;
    await call(id.host, "change_schedule", [
      event.id,
      randomUUID(),
      event.sessions[session],
      start ? "reschedule" : "cancel",
      "The hall has no power.",
      start,
      JSON.stringify({
        [event.sessions[session]]: { starts_at, ends_at, revision },
      }),
    ]);
  }
  /** Lets time pass for a session. One with bookings has no other way to be earlier. */
  const setTimes = (
    event: Show,
    session: number,
    starts: string,
    ends: string | null,
  ) =>
    db.transaction(async (tx) => {
      await tx.exec("set local session_replication_role=replica");
      await tx.query(
        "update public.event_sessions set starts_at=now()+$2::interval, ends_at=now()+$3::interval where id=$1",
        [event.sessions[session], starts, ends],
      );
    });

  /** Offers a ticket and has it accepted. */
  async function give(from: Person, ticket: { id: string }, to: Person) {
    const offer = await call<{ id: string }>(id[from], "offer_ticket", [
      ticket.id,
      address(to),
    ]);
    const { state } = await call<{ state: string }>(
      id[to],
      "respond_to_transfer",
      [offer.id, "accept"],
    );
    expect(state).toBe("accepted");
    return call<WorldTicket>(id[to], "owned_ticket", [ticket.id]);
  }
  /** Lets somebody in, now or at another time. */
  async function enter(
    event: Show,
    ticket: { id: string; code: string },
    { session = 0, at }: { session?: number; at?: string } = {},
  ) {
    const { status } = await call<{ status: string }>(
      id.host,
      "check_in_ticket",
      [event.id, event.sessions[session], ticket.code],
    );
    expect(status).toBe("accepted");
    if (at)
      await all(
        "update public.ticket_check_ins set checked_in_at=$2 where ticket_id=$1",
        [ticket.id, at],
      );
  }
  return {
    db,
    id,
    apply,
    all,
    as,
    call,
    service,
    approve,
    show,
    hold,
    buy,
    promo,
    ticketsOf,
    care,
    refund,
    settle,
    change,
    setTimes,
    give,
    enter,
  };
}
export type World = Awaited<ReturnType<typeof openWorld>>;

/** Every function in the two schemas, and who may call it. */
export const functionRights = (world: World) =>
  world.all<{
    name: string;
    volatility: string;
    definer: boolean;
    config: string[] | null;
    source: string;
    anon: boolean;
    signed_in: boolean;
    service: boolean;
  }>(`
    select p.oid::regprocedure::text as name, p.provolatile as volatility, p.prosecdef as definer,
      p.proconfig as config, p.prosrc as source,
      has_function_privilege('anon', p.oid, 'execute') as anon,
      has_function_privilege('authenticated', p.oid, 'execute') as signed_in,
      has_function_privilege('service_role', p.oid, 'execute') as service
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)`);
