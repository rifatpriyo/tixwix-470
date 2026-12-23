import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The rules R1 to R10 of docs/ticket-transfer/PLAN.md, on a real PostgreSQL
// engine (WASM) with one connection and a scaffold in place of Supabase Auth.
// People who act in the same moment are in tests/native/transfers.mjs.
const latest = "20261224090000_ticket_transfers.sql";
const files = readdirSync("supabase/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort();

type Transfer = {
  id: string;
  role: "sender" | "recipient";
  state:
    "pending" | "accepted" | "declined" | "canceled" | "expired" | "closed";
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  to_email: string;
  from_name: string | null;
  ticket_id: string | null;
  event_id: string;
};
type Ticket = {
  id: string;
  booking_id: string | null;
  event_id: string;
  label: string;
  code: string;
  status: string;
  starts_at: string;
  checked_in_at: string | null;
  transfer: {
    refusal: string | null;
    offer: { id: string; to_email: string; expires_at: string } | null;
    passed_to: string | null;
    received_from: string | null;
  };
};
type Booking = {
  id: string;
  quote_version: number;
  refund_policy: { id: string };
};
type Care = {
  mode: string;
  schedule: { id: string; action: string; decision: string | null } | null;
  options: {
    id: string;
    refund_minor: number;
    eligible: boolean;
    reason: string | null;
  }[];
};
type Notice = {
  id: string;
  kind: string;
  title: string;
  message: string;
  booking_id: string | null;
  ticket_id: string | null;
  transfer_id: string | null;
  event_title: string;
};
type Show = { id: string; title: string; session: string; standing: string };

const names = {
  host: "Demo Host",
  admin: "Admin",
  nusrat: "Nusrat Jahan",
  arif: "Arif Hossain",
  bela: "Bela Roy",
  stranger: "Somebody Else",
};
type Person = keyof typeof names;
const address = (person: string) => `${person}@example.test`;
/** Prices nobody could mistake for another number. */
const price = 77700;
const code = (code: string) => expect.objectContaining({ code });
const hours = 3600000;

/** One database with a host, a buyer and people to give tickets to. */
async function open(upTo = latest) {
  const db = new PGlite();
  await db.exec(readFileSync("tests/support/reservation-fixture.sql", "utf8"));
  const apply = async (file: string) =>
    db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const file of files) if (file <= upTo) await apply(file);
  const all = async <T>(sql: string, values: unknown[] = []) =>
    (await db.query<T>(sql, values)).rows;

  const id = {} as Record<Person, string>;
  async function register(
    email: string,
    display_name = "",
    confirmed = true,
  ): Promise<string> {
    const user = randomUUID();
    await db.query(
      "insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values($1,$2,$3,case when $4 then now() end)",
      [user, email, { display_name }, confirmed],
    );
    return user;
  }
  for (const [person, name] of Object.entries(names))
    id[person as Person] = await register(address(person), name);
  await db.query(
    "insert into public.user_roles(user_id,role) values($1,'admin'),($2,'host')",
    [id.admin, id.host],
  );
  const [application] = await all<{ id: string }>(
    "insert into public.host_applications(applicant_id,organizer_name,contact_email,contact_phone,description,status,reviewed_at) values($1,'Organizer','host@example.com','+8801712345678','We organize community concerts and cultural events.','approved',now()) returning id",
    [id.host],
  );
  await db.query(
    "insert into public.host_profiles(user_id,application_id,organizer_name,contact_email,contact_phone,description) values($1,$2,'Organizer','host@example.com','+8801712345678','Community events')",
    [id.host, application.id],
  );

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

  /** A published event with standing tickets, starting in 2099 or when asked. */
  async function show(starts = "2099-12-20T13:00:00Z"): Promise<Show> {
    const title = `Night ${randomUUID().slice(0, 8)}`;
    const [event] = await all<{ id: string }>(
      "insert into public.events(host_id,title,category,organizer_name,status) values($1,$2,'concert','Organizer','published') returning id",
      [id.host, title],
    );
    const [session] = await all<{ id: string }>(
      "insert into public.event_sessions(event_id,starts_at,ends_at) values($1,$2::timestamptz,$2::timestamptz+interval '2 hours') returning id",
      [event.id, starts],
    );
    const [standing] = await all<{ id: string }>(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity) values($1,'Standing',$2,100) returning id",
      [event.id, price],
    );
    return {
      id: event.id,
      title,
      session: session.id,
      standing: standing.id,
    };
  }
  const tickets = (user: string, booking: { id: string }) =>
    call<Ticket[]>(user, "booking_tickets", [booking.id]);
  async function buy(user: string, event: Show, quantity: number) {
    const booking = await call<Booking>(user, "create_reservation", [
      event.session,
      randomUUID(),
      [],
      JSON.stringify([{ category_id: event.standing, quantity }]),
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
    return { id: booking.id, tickets: await tickets(user, booking) };
  }
  const care = (user: string, booking: { id: string }) =>
    call<Care>(user, "booking_care", [booking.id]);
  /** Asks for the money back for some tickets, or all that can be paid back. */
  async function refund(user: string, booking: { id: string }, ids?: string[]) {
    const quote = await care(user, booking);
    const chosen = quote.options.filter((o) =>
      ids ? ids.includes(o.id) : o.eligible,
    );
    return call<{ id: string; amount_minor: number; state: string }>(
      user,
      "request_refund",
      [
        booking.id,
        randomUUID(),
        chosen.map((o) => o.id),
        quote.mode,
        chosen.reduce((sum, o) => sum + o.refund_minor, 0),
        quote.schedule?.id ?? null,
      ],
    );
  }
  const settle = (
    refund: { id: string; amount_minor: number },
    outcome: string,
  ) =>
    service("record_refund_callback", [
      randomUUID(),
      refund.id,
      refund.amount_minor,
      "BDT",
      outcome,
    ]);
  type Operations = {
    sessions: {
      id: string;
      starts_at: string;
      ends_at: string;
      revision: number;
      unused: number;
      passed_on: number;
    }[];
  };
  const operations = (event: Show) =>
    call<Operations>(id.host, "event_operations", [event.id]);
  /** Moves the session, or cancels it when there is no new start. */
  async function change(event: Show, start: string | null, key = randomUUID()) {
    const { sessions } = await operations(event);
    const { starts_at, ends_at, revision } = sessions[0];
    const values = [
      event.id,
      key,
      event.session,
      start ? "reschedule" : "cancel",
      "The hall has no power.",
      start,
      JSON.stringify({ [event.session]: { starts_at, ends_at, revision } }),
    ];
    await call(id.host, "change_schedule", values);
    return values;
  }

  const offer = (user: string, ticket: { id: string }, email: string) =>
    call<Transfer>(user, "offer_ticket", [ticket.id, email]);
  const read = (user: string, offer: { id: string }) =>
    call<Transfer>(user, "ticket_transfer", [offer.id]);
  const respond = (user: string, offer: { id: string }, action: string) =>
    call<Transfer>(user, "respond_to_transfer", [offer.id, action]);
  const received = (user: string, page = 1) =>
    call<{ offers: Transfer[]; tickets: Ticket[] }>(user, "received_tickets", [
      page,
    ]);
  /** The same for one event: people here have offers from other tests too. */
  async function mine(user: string, event: Show) {
    const { offers, tickets } = await received(user);
    const here = (item: { event_id: string }) => item.event_id === event.id;
    return { offers: offers.filter(here), tickets: tickets.filter(here) };
  }
  const owned = (user: string, ticket: { id: string }) =>
    call<Ticket>(user, "owned_ticket", [ticket.id]);
  /** Offers a ticket and has it accepted. */
  async function give(from: string, ticket: { id: string }, to: string) {
    const [{ email }] = await all<{ email: string }>(
      "select email from auth.users where id=$1",
      [to],
    );
    const accepted = await respond(
      to,
      await offer(from, ticket, email),
      "accept",
    );
    expect(accepted.state).toBe("accepted");
    return accepted;
  }
  const door = (event: Show, credential: string) =>
    call<{ status: string; reason?: string }>(id.host, "check_in_ticket", [
      event.id,
      event.session,
      credential,
    ]);

  /** Runs the worker until nothing is due, and reads one person's inbox. */
  async function inbox(user: string, event: Show) {
    for (;;) {
      const done = await service<Record<string, number>>(
        "deliver_notices",
        [100],
      );
      expect(done.failed + done.retried).toBe(0);
      if (!(done.delivered + done.suppressed)) break;
    }
    const found: Notice[] = [];
    for (let page = 1; ; page++) {
      const rows = await call<Notice[]>(user, "notification_inbox", [page]);
      found.push(...rows.slice(0, 25));
      if (rows.length < 26) break;
    }
    return found.filter((notice) => notice.event_title === event.title);
  }
  /** Lets the time for the reminders of an event come. */
  const remind = (event: Show) =>
    db.query(
      "update private.notification_jobs set run_at=now() where event_id=$1 and kind='reminder' and state='queued'",
      [event.id],
    );
  /** Makes an offer older, as if this many hours had passed since. */
  const age = (offer: { id: string }, by: number) =>
    db.query(
      "update private.ticket_transfers set created_at=created_at-make_interval(hours=>$2), expires_at=expires_at-make_interval(hours=>$2) where id=$1",
      [offer.id, by],
    );
  /** The doors open. A session with bookings has no other way to be earlier. */
  const begin = (event: Show) =>
    db.transaction(async (tx) => {
      await tx.exec("set local session_replication_role=replica");
      await tx.query(
        "update public.event_sessions set starts_at=now()-interval '1 minute', ends_at=now()+interval '1 hour' where id=$1",
        [event.session],
      );
    });
  return {
    db,
    id,
    apply,
    all,
    as,
    call,
    register,
    show,
    buy,
    tickets,
    care,
    refund,
    settle,
    operations,
    change,
    offer,
    read,
    respond,
    received,
    mine,
    owned,
    give,
    door,
    inbox,
    remind,
    age,
    begin,
  };
}
type World = Awaited<ReturnType<typeof open>>;

describe("tickets that change hands, on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await open();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  it("hands a ticket over with a new code, and leaves the booking alone (R1, R5, R6, R7, R10)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 3);
    const [ticket, ...others] = booking.tickets;
    expect(ticket).toMatchObject({
      booking_id: booking.id,
      event_id: event.id,
      status: "valid",
      transfer: {
        refusal: null,
        offer: null,
        passed_to: null,
        received_from: null,
      },
    });

    const offer = await w.offer(nusrat, ticket, address("arif"));
    expect(offer).toEqual({
      id: expect.any(String),
      role: "sender",
      state: "pending",
      created_at: expect.any(String),
      expires_at: expect.any(String),
      decided_at: null,
      to_email: address("arif"),
      from_name: names.nusrat,
      ticket_id: ticket.id,
      event_id: event.id,
      event_title: event.title,
      venue_name: "",
      starts_at: ticket.starts_at,
      label: "Standing",
      category_name: "Standing",
      is_numbered: false,
      admission_number: 1,
    });

    // Until somebody accepts, nothing changes.
    expect(await w.tickets(nusrat, booking)).toEqual([
      {
        ...ticket,
        transfer: {
          ...ticket.transfer,
          offer: {
            id: offer.id,
            to_email: address("arif"),
            expires_at: offer.expires_at,
          },
        },
      },
      ...others,
    ]);
    expect(await w.read(arif, offer)).toEqual({
      ...offer,
      role: "recipient",
      ticket_id: null,
    });
    expect(await w.mine(arif, event)).toEqual({
      offers: [await w.read(arif, offer)],
      tickets: [],
    });
    await expect(w.owned(arif, ticket)).rejects.toEqual(code("P0002"));

    const accepted = await w.respond(arif, offer, "accept");
    expect(accepted).toEqual({
      ...offer,
      role: "recipient",
      state: "accepted",
      decided_at: expect.any(String),
      ticket_id: ticket.id,
    });

    // The holder has a code of their own.
    const held = await w.owned(arif, ticket);
    expect(held).toEqual({
      ...ticket,
      booking_id: null,
      code: expect.stringMatching(/^[0-9A-F]{32}$/),
      transfer: { ...ticket.transfer, received_from: names.nusrat },
    });
    expect(held.code).not.toBe(ticket.code);
    expect(await w.mine(arif, event)).toEqual({ offers: [], tickets: [held] });

    // The buyer sees that it is gone, and to whom they sent it. No more.
    const passedOn = {
      ...ticket,
      code: "",
      status: "passed_on",
      transfer: { ...ticket.transfer, passed_to: address("arif") },
    };
    expect(await w.tickets(nusrat, booking)).toEqual([passedOn, ...others]);
    expect(await w.owned(nusrat, ticket)).toEqual(passedOn);
    expect(await w.read(nusrat, offer)).toEqual({
      ...accepted,
      role: "sender",
      ticket_id: null,
    });
    expect(await w.mine(nusrat, event)).toEqual({ offers: [], tickets: [] });
    await expect(w.offer(nusrat, ticket, address("bela"))).rejects.toEqual(
      code("P0002"),
    );

    // One booking, and it is still Nusrat's.
    const bookings = await w.all(
      "select customer_id from public.bookings where event_id=$1",
      [event.id],
    );
    expect(bookings).toEqual([{ customer_id: nusrat }]);
    expect(await w.call(arif, "confirmed_bookings", [1])).toEqual([]);
    for (const name of ["booking_tickets", "booking_care"])
      await expect(w.call(arif, name, [booking.id])).rejects.toEqual(
        code("P0002"),
      );

    // The door: the old code is dead and says why, and only the new one works.
    const dead = { status: "invalid", reason: "transferred" };
    expect(await w.door(event, ticket.code)).toEqual(dead);
    expect(await w.door(event, held.code)).toEqual({
      status: "accepted",
      label: "Standing",
      category_name: "Standing",
      checked_in_at: expect.any(String),
    });
    expect(await w.door(event, ticket.code)).toEqual(dead);
    expect((await w.door(event, held.code)).status).toBe("already_checked_in");
    expect((await w.door(event, others[0].code)).status).toBe("accepted");
    expect(await w.door(event, "0".repeat(32))).toEqual({ status: "invalid" });
    // The door of another event learns nothing.
    expect(await w.door(await w.show(), ticket.code)).toEqual({
      status: "invalid",
    });
    // That it was used is not the buyer's to know.
    expect(await w.tickets(nusrat, booking)).toMatchObject([
      passedOn,
      { checked_in_at: expect.any(String) },
      { checked_in_at: null },
    ]);
    expect((await w.owned(arif, ticket)).checked_in_at).toEqual(
      expect.any(String),
    );
  });

  it("answers the same whether the address has an account, and waits for one (R2)", async () => {
    const { nusrat } = w.id;
    const event = await w.show();
    const { tickets } = await w.buy(nusrat, event, 2);
    const email = `new-${randomUUID().slice(0, 8)}@example.test`;
    const known = await w.offer(nusrat, tickets[0], address("arif"));
    const unknown = await w.offer(nusrat, tickets[1], email);
    const plain = (offer: object) => ({
      ...offer,
      id: "",
      ticket_id: "",
      to_email: "",
      admission_number: 0,
      created_at: "",
      expires_at: "",
    });
    expect(plain(unknown)).toEqual(plain(known));
    expect(await w.mine(nusrat, event)).toEqual({ offers: [], tickets: [] });

    // Registering is not enough. Confirming the address is, however it is written.
    const late = await w.register(email.toUpperCase(), "Late Comer", false);
    expect(await w.received(late)).toEqual({ offers: [], tickets: [] });
    for (const action of ["accept", "decline", "cancel"])
      await expect(w.respond(late, unknown, action)).rejects.toEqual(
        code("P0002"),
      );
    await expect(w.read(late, unknown)).rejects.toEqual(code("P0002"));

    await w.db.query(
      "update auth.users set email_confirmed_at=now() where id=$1",
      [late],
    );
    expect((await w.received(late)).offers.map(({ id }) => id)).toEqual([
      unknown.id,
    ]);
    expect(await w.respond(late, unknown, "accept")).toMatchObject({
      state: "accepted",
      ticket_id: tickets[1].id,
    });
    expect((await w.owned(late, tickets[1])).code).toMatch(/^[0-9A-F]{32}$/);
  });

  it("tells strangers nothing, and lets each side give only its own answers (R2)", async () => {
    const { nusrat, arif, bela, stranger } = w.id;
    const event = await w.show();
    const { tickets } = await w.buy(nusrat, event, 2);
    const offer = await w.offer(nusrat, tickets[0], address("arif"));
    const missing = { id: randomUUID() };
    for (const id of [offer, missing]) {
      await expect(w.read(stranger, id)).rejects.toEqual(code("P0002"));
      for (const action of ["accept", "decline", "cancel", "nonsense"])
        await expect(w.respond(stranger, id, action)).rejects.toEqual(
          code("P0002"),
        );
    }
    // A stranger, and even the recipient, has no ticket to offer yet.
    for (const user of [stranger, arif])
      for (const ticket of [tickets[0], missing])
        await expect(w.offer(user, ticket, address("bela"))).rejects.toEqual(
          code("P0002"),
        );

    for (const [user, action] of [
      [nusrat, "accept"],
      [nusrat, "decline"],
      [arif, "cancel"],
    ])
      await expect(w.respond(user, offer, action)).rejects.toEqual(
        code("42501"),
      );
    for (const action of ["keep", "", null])
      await expect(
        w.call(arif, "respond_to_transfer", [offer.id, action]),
      ).rejects.toEqual(code("22023"));
    expect((await w.read(nusrat, offer)).state).toBe("pending");

    // Once answered, it is for the person who answered, and for nobody who
    // gets the address later.
    await w.respond(arif, offer, "decline");
    await w.db.query("update auth.users set email=$2 where id=$1", [
      arif,
      "arif.new@example.test",
    ]);
    await w.db.query("update auth.users set email=$2 where id=$1", [
      bela,
      address("arif"),
    ]);
    try {
      await expect(w.read(bela, offer)).rejects.toEqual(code("P0002"));
      expect((await w.read(arif, offer)).state).toBe("declined");
    } finally {
      await w.db.query("update auth.users set email=$2 where id=$1", [
        bela,
        address("bela"),
      ]);
      await w.db.query("update auth.users set email=$2 where id=$1", [
        arif,
        address("arif"),
      ]);
    }
  });

  it("never lets a person who took over the address of their own offer accept it", async () => {
    const mover = await w.register("mover@example.test", "Mover");
    const { tickets } = await w.buy(mover, await w.show(), 1);
    const offer = await w.offer(mover, tickets[0], "moved@example.test");
    await w.db.query("update auth.users set email=$2 where id=$1", [
      mover,
      "moved@example.test",
    ]);
    expect((await w.received(mover)).offers).toEqual([]);
    await expect(w.respond(mover, offer, "accept")).rejects.toEqual(
      code("42501"),
    );
    expect((await w.respond(mover, offer, "cancel")).state).toBe("canceled");
  });

  it("refuses to offer a ticket that cannot change hands, and says why (R3)", async () => {
    const { nusrat } = w.id;
    const to = address("arif");
    const refused = async (
      user: string,
      ticket: Ticket,
      why: RegExp,
    ): Promise<void> => {
      await expect(w.offer(user, ticket, to)).rejects.toEqual(
        expect.objectContaining({
          code: "PT409",
          message: expect.stringMatching(why),
        }),
      );
      const { transfer } = await w.owned(user, ticket);
      expect(transfer.refusal).toMatch(why);
      expect(transfer.offer).toBeNull();
    };
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 4);
    const [used, pending, repaid, good] = booking.tickets;
    await w.door(event, used.code);
    await refused(nusrat, used, /used/);
    await w.refund(nusrat, booking, [pending.id]);
    await refused(nusrat, pending, /refund/i);
    await w.settle(await w.refund(nusrat, booking, [repaid.id]), "succeeded");
    await refused(nusrat, repaid, /canceled/);

    for (const wrong of [
      null,
      "",
      "   ",
      "arif",
      "arif@example",
      "@example.test",
      "arif @example.test",
      "a@b@example.test",
      `${"a".repeat(250)}@example.test`,
    ])
      await expect(
        w.call(nusrat, "offer_ticket", [good.id, wrong]),
      ).rejects.toEqual(code("22023"));
    for (const own of [address("nusrat"), ` ${"NUSRAT@Example.TEST"} `])
      await expect(w.offer(nusrat, good, own)).rejects.toEqual(code("PT409"));
    expect((await w.owned(nusrat, good)).transfer.refusal).toBeNull();

    // On hold because the date changed, until the buyer says yes.
    await w.change(event, "2099-12-22T13:00:00Z");
    await refused(nusrat, good, /date/);
    const { schedule } = await w.care(nusrat, booking);
    await w.call(nusrat, "accept_reschedule", [booking.id, schedule!.id]);
    const again = await w.offer(nusrat, good, to);
    expect(again.state).toBe("pending");
    await w.respond(nusrat, again, "cancel");
    await w.change(event, null);
    await refused(nusrat, good, /canceled/);

    const started = await w.show();
    const { tickets } = await w.buy(nusrat, started, 1);
    await w.begin(started);
    await refused(nusrat, tickets[0], /started/);
    // A ticket on hold after "no" cannot be offered either.
    const moved = await w.show();
    const declined = await w.buy(nusrat, moved, 1);
    await w.change(moved, "2099-12-22T13:00:00Z");
    const back = await w.refund(nusrat, declined);
    await w.settle(back, "failed");
    await refused(nusrat, declined.tickets[0], /date/);
  });

  it("keeps one open offer for each ticket, for 48 hours and never past the start (R4)", async () => {
    const { nusrat, arif, bela } = w.id;
    const event = await w.show();
    const { tickets } = await w.buy(nusrat, event, 1);
    const [ticket] = tickets;
    const offer = await w.offer(nusrat, ticket, address("arif"));
    expect(Date.parse(offer.expires_at) - Date.parse(offer.created_at)).toBe(
      48 * hours,
    );
    expect(await w.offer(nusrat, ticket, "  ARIF@example.Test ")).toEqual(
      offer,
    );
    await expect(w.offer(nusrat, ticket, address("bela"))).rejects.toEqual(
      code("PT409"),
    );

    const soon = new Date(Date.now() + 5 * hours).toISOString();
    const tonight = await w.buy(nusrat, await w.show(soon), 1);
    const short = await w.offer(nusrat, tonight.tickets[0], address("arif"));
    expect(Date.parse(short.expires_at)).toBe(Date.parse(soon));

    // Five times in a day, however each one ended. Asking again for the open
    // one is not another time.
    await w.respond(nusrat, offer, "cancel");
    for (const end of ["decline", "cancel", "expire", "leave open"]) {
      const next = await w.offer(nusrat, ticket, address("arif"));
      if (end === "decline") await w.respond(arif, next, end);
      if (end === "cancel") await w.respond(nusrat, next, end);
      if (end === "expire")
        await w.db.query(
          "update private.ticket_transfers set expires_at=now() where id=$1",
          [next.id],
        );
      if (end === "leave open") {
        expect((await w.offer(nusrat, ticket, address("arif"))).id).toBe(
          next.id,
        );
        await w.respond(nusrat, next, "cancel");
      }
    }
    await expect(w.offer(nusrat, ticket, address("arif"))).rejects.toEqual(
      expect.objectContaining({
        code: "PT409",
        message: expect.stringMatching(/five times/),
      }),
    );
    // The first of them is a day old now, so one more is allowed.
    await w.age(offer, 24);
    await w.give(nusrat, ticket, bela);
    // The new holder has a count of their own.
    expect((await w.offer(bela, ticket, address("arif"))).state).toBe(
      "pending",
    );
  });

  it("changes nothing when an offer is declined, taken back or runs out (R5, R6)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 3);
    const ends = ["declined", "canceled", "expired"] as const;
    for (const [i, end] of ends.entries()) {
      const ticket = booking.tickets[i];
      const offer = await w.offer(nusrat, ticket, address("arif"));
      if (end === "declined") await w.respond(arif, offer, "decline");
      if (end === "canceled") await w.respond(nusrat, offer, "cancel");
      if (end === "expired") await w.age(offer, 49);
      // Too late, twice, or the other way round: the answer is the offer.
      const now = await w.read(arif, offer);
      expect(now).toMatchObject({ state: end, ticket_id: null });
      expect(Date.parse(now.decided_at!)).toBeGreaterThan(0);
      for (const action of ["accept", "decline", "accept"])
        expect(await w.respond(arif, offer, action)).toEqual(now);
      expect(await w.respond(nusrat, offer, "cancel")).toEqual({
        ...now,
        role: "sender",
        ticket_id: ticket.id,
      });
      expect((await w.mine(arif, event)).offers).toEqual([]);
    }
    expect(await w.tickets(nusrat, booking)).toEqual(booking.tickets);

    // The time it ended does not depend on whether anybody looked since.
    const [, , late] = booking.tickets;
    const [first] = await w.all<{ id: string }>(
      "select id from private.ticket_transfers where ticket_id=$1",
      [late.id],
    );
    const before = await w.read(nusrat, first);
    const second = await w.offer(nusrat, late, address("arif"));
    expect(second.id).not.toBe(first.id);
    expect(await w.read(nusrat, first)).toEqual(before);
    for (const { code } of booking.tickets)
      expect((await w.door(event, code)).status).toBe("accepted");
  });

  it("closes an open offer when the ticket is used or refunded, or the session changes (R5)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const closed = async (offer: Transfer, ticket: Ticket) => {
      expect((await w.mine(arif, event)).offers).toEqual([]);
      const now = await w.read(arif, offer);
      expect(now).toMatchObject({ state: "closed", ticket_id: null });
      expect(now.decided_at).not.toBeNull();
      expect(await w.respond(arif, offer, "accept")).toEqual(now);
      expect((await w.respond(nusrat, offer, "cancel")).state).toBe("closed");
      expect((await w.owned(nusrat, ticket)).transfer.offer).toBeNull();
      await expect(w.owned(arif, ticket)).rejects.toEqual(code("P0002"));
    };
    const booking = await w.buy(nusrat, event, 4);
    const [used, repaid, kept, other] = booking.tickets;

    const first = await w.offer(nusrat, used, address("arif"));
    expect((await w.door(event, used.code)).status).toBe("accepted");
    await closed(first, used);

    const second = await w.offer(nusrat, repaid, address("arif"));
    const back = await w.refund(nusrat, booking, [repaid.id]);
    await closed(second, repaid);
    // The refund failed, so the ticket is good again. The offer stays closed.
    await w.settle(back, "failed");
    expect((await w.owned(nusrat, repaid)).status).toBe("valid");
    await closed(second, repaid);

    const third = await w.offer(nusrat, kept, address("arif"));
    const fourth = await w.offer(nusrat, other, address("arif"));
    await w.change(event, "2099-12-22T13:00:00Z");
    await closed(third, kept);
    await closed(fourth, other);

    const { schedule } = await w.care(nusrat, booking);
    await w.call(nusrat, "accept_reschedule", [booking.id, schedule!.id]);
    const fifth = await w.offer(nusrat, kept, address("arif"));
    await w.change(event, null);
    await closed(fifth, kept);
  });

  it("pays only the buyer back, and for a passed on ticket only when the organizer cancels (R7, R8)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 4);
    const [own, passed, used, returned] = booking.tickets;
    await w.give(nusrat, passed, arif);
    await w.give(nusrat, used, arif);
    await w.give(nusrat, returned, arif);
    await w.give(arif, returned, nusrat);
    await w.door(event, (await w.owned(arif, used)).code);

    const options = async () => {
      const { mode, options } = await w.care(nusrat, booking);
      return {
        mode,
        options: Object.fromEntries(
          options.map(({ id, eligible, refund_minor, reason }) => [
            id,
            [eligible, refund_minor, reason],
          ]),
        ),
      };
    };
    // Used or not, the buyer reads the same about both.
    const gone = [false, 0, "You passed this ticket on."];
    expect(await options()).toEqual({
      mode: "voluntary",
      options: {
        [own.id]: [true, price, null],
        [passed.id]: gone,
        [used.id]: gone,
        [returned.id]: [true, price, null],
      },
    });
    for (const ids of [[passed.id], [own.id, passed.id]])
      await expect(w.refund(nusrat, booking, ids)).rejects.toEqual(
        code("PT409"),
      );
    // The holder has no way to ask at all.
    await expect(
      w.call(arif, "request_refund", [
        booking.id,
        randomUUID(),
        [passed.id],
        "voluntary",
        price,
        null,
      ]),
    ).rejects.toEqual(code("P0002"));

    await w.change(event, null);
    expect(await options()).toEqual({
      mode: "organizer_cancel",
      options: {
        [own.id]: [true, price, null],
        [passed.id]: [true, price, null],
        [used.id]: [false, 0, "Already checked in."],
        [returned.id]: [true, price, null],
      },
    });
    const back = await w.refund(nusrat, booking);
    expect(back.amount_minor).toBe(3 * price);
    await w.settle(back, "succeeded");
    expect(await w.owned(arif, passed)).toMatchObject({
      status: "canceled",
      code: "",
      booking_id: null,
    });
    const refunds = await w.all(
      "select booking_id, actor_id, amount_minor::int from private.refunds where booking_id=$1",
      [booking.id],
    );
    expect(refunds).toEqual([
      { booking_id: booking.id, actor_id: nusrat, amount_minor: 3 * price },
    ]);
  });

  it("moves with the session: the holder is not asked, and the buyer only about their own (R9)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const some = await w.buy(nusrat, event, 2);
    const none = await w.buy(nusrat, event, 1);
    const [mine, passed] = some.tickets;
    await w.give(nusrat, passed, arif);
    await w.give(nusrat, none.tickets[0], arif);
    const old = await w.owned(arif, passed);
    expect((await w.operations(event)).sessions).toMatchObject([
      { unused: 3, passed_on: 2 },
    ]);

    const starts = "2099-12-22T13:00:00Z";
    const values = await w.change(event, starts);
    const held = await w.owned(arif, passed);
    expect(held.status).toBe("valid");
    expect(held.code).toMatch(/^[0-9A-F]{32}$/);
    expect(held.code).not.toBe(old.code);
    expect(Date.parse(held.starts_at)).toBe(Date.parse(starts));
    expect(await w.door(event, old.code)).toEqual({ status: "invalid" });
    // The buyer's first code was replaced because of the transfer, before that.
    expect(await w.door(event, passed.code)).toEqual({
      status: "invalid",
      reason: "transferred",
    });

    // Some tickets left: asked, and about those only.
    const asked = await w.care(nusrat, some);
    expect(asked).toMatchObject({
      mode: "declined_reschedule",
      schedule: { decision: "pending" },
    });
    expect(asked.options.map((o) => [o.id, o.eligible])).toEqual([
      [mine.id, true],
      [passed.id, false],
    ]);
    expect(await w.tickets(nusrat, some)).toMatchObject([
      { status: "schedule_hold", code: "" },
      { status: "passed_on", code: "" },
    ]);
    // None left: not asked.
    const spared = await w.care(nusrat, none);
    expect(spared.schedule).toBeNull();
    expect(spared.mode).toBe("voluntary");

    // The same request again changes nothing.
    await w.call(w.id.host, "change_schedule", values);
    expect(await w.owned(arif, passed)).toEqual(held);
    expect(await w.care(nusrat, some)).toEqual(asked);

    // "No" pays back the buyer's own ticket. The holder's still works.
    const back = await w.refund(nusrat, some);
    expect(back.amount_minor).toBe(price);
    await w.settle(back, "succeeded");
    expect((await w.door(event, held.code)).status).toBe("accepted");
    expect((await w.operations(event)).sessions).toMatchObject([
      { unused: 1, passed_on: 1 },
    ]);
  });

  it("asks a buyer again who said yes before, and not one who has nothing left since (R9)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 1);
    await w.change(event, "2099-12-22T13:00:00Z");
    const { schedule } = await w.care(nusrat, booking);
    await w.call(nusrat, "accept_reschedule", [booking.id, schedule!.id]);
    await w.give(nusrat, booking.tickets[0], arif);
    await w.change(event, "2099-12-24T13:00:00Z");
    const now = await w.care(nusrat, booking);
    expect(now.mode).toBe("voluntary");
    expect(now.schedule?.decision).not.toBe("pending");
    expect((await w.owned(arif, booking.tickets[0])).status).toBe("valid");
  });

  it("goes from the buyer to B, to C and back, and follows the buyer's answer again (R7, R9)", async () => {
    const { nusrat, arif, bela } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 2);
    const [ticket, own] = booking.tickets;
    const codes = [ticket.code];
    const first = await w.give(nusrat, ticket, arif);
    codes.push((await w.owned(arif, ticket)).code);
    const second = await w.give(arif, ticket, bela);
    codes.push((await w.owned(bela, ticket)).code);

    // Each person knows the step they took part in, and no other.
    expect(await w.tickets(nusrat, booking)).toMatchObject([
      { status: "passed_on", transfer: { passed_to: address("arif") } },
      { status: "valid" },
    ]);
    expect((await w.owned(bela, ticket)).transfer.received_from).toBe(
      names.arif,
    );
    await expect(w.owned(arif, ticket)).rejects.toEqual(code("P0002"));
    expect(await w.mine(arif, event)).toEqual({ offers: [], tickets: [] });
    expect(await w.read(arif, first)).toMatchObject({
      state: "accepted",
      ticket_id: null,
    });
    await expect(w.read(nusrat, second)).rejects.toEqual(code("P0002"));
    await expect(w.read(bela, first)).rejects.toEqual(code("P0002"));

    // Moved, and the buyer says no for the ticket they still have.
    await w.change(event, "2099-12-22T13:00:00Z");
    codes.push((await w.owned(bela, ticket)).code);
    await w.settle(await w.refund(nusrat, booking), "succeeded");
    expect((await w.owned(nusrat, own)).status).toBe("canceled");
    const third = await w.give(bela, ticket, nusrat);

    expect(third.ticket_id).toBe(ticket.id);
    const [back] = await w.tickets(nusrat, booking);
    expect(back).toMatchObject({
      booking_id: booking.id,
      status: "schedule_hold",
      code: "",
      transfer: { offer: null, passed_to: null, received_from: null },
    });
    expect(back.transfer.refusal).toMatch(/date/);
    expect(await w.mine(nusrat, event)).toEqual({ offers: [], tickets: [] });
    expect(
      await w.all("select holder_id from public.tickets where id=$1", [
        ticket.id,
      ]),
    ).toEqual([{ holder_id: null }]);
    // The answer was no, so this one can be paid back too.
    const repaid = await w.refund(nusrat, booking);
    expect(repaid.amount_minor).toBe(price);
    // Every code on the way is dead, and the door knows which were passed on.
    const reasons = [];
    for (const code of codes) {
      const answer = await w.door(event, code);
      expect(answer.status).toBe("invalid");
      reasons.push(answer.reason);
    }
    expect(reasons).toEqual([
      "transferred",
      "transferred",
      undefined,
      "transferred",
    ]);

    // Without a change of date, a ticket that came back simply works.
    const calm = await w.show();
    const { tickets } = await w.buy(nusrat, calm, 1);
    await w.give(nusrat, tickets[0], arif);
    await w.give(arif, tickets[0], nusrat);
    const again = await w.owned(nusrat, tickets[0]);
    expect(again.status).toBe("valid");
    expect((await w.door(calm, again.code)).status).toBe("accepted");
  });

  it("sends the five notices of an offer, each to the right person and page", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const { tickets } = await w.buy(nusrat, event, 4);
    const [taken, declined, ignored, withdrawn] = tickets;
    const to = address("arif");
    const plain = async (user: string) =>
      (await w.inbox(user, event))
        .filter(({ kind }) => kind === "transfer")
        .map(({ title, ticket_id, transfer_id, booking_id }) => ({
          title,
          ticket_id,
          transfer_id,
          booking_id,
        }));
    const notice = (
      title: string,
      transfer: Transfer,
      ticket: Ticket | null,
    ) => ({
      title,
      ticket_id: ticket && ticket.id,
      transfer_id: transfer.id,
      booking_id: null,
    });
    const first = await w.offer(nusrat, taken, to);
    const second = await w.offer(nusrat, declined, to);
    const third = await w.offer(nusrat, ignored, to);
    const fourth = await w.offer(nusrat, withdrawn, to);
    // Taken back before the worker came: the recipient hears nothing of it.
    await w.respond(nusrat, fourth, "cancel");
    const title = "Someone wants to give you a ticket";
    const offered = [first, second, third].map((o) => notice(title, o, null));
    const sorted = (list: { title: string; transfer_id: string | null }[]) =>
      [...list].sort((a, b) =>
        `${a.title}${a.transfer_id}`.localeCompare(
          `${b.title}${b.transfer_id}`,
        ),
      );
    expect(sorted(await plain(arif))).toEqual(sorted(offered));
    expect(await plain(nusrat)).toEqual([]);

    await w.respond(arif, first, "accept");
    await w.respond(arif, second, "decline");
    await w.age(third, 49);
    await w.db.query(
      "update private.notification_jobs set run_at=run_at-interval '49 hours' where event_id=$1 and kind='transfer' and state='queued' and run_at>now()",
      [event.id],
    );
    expect(sorted(await plain(arif))).toEqual(
      sorted([...offered, notice("The ticket is yours", first, taken)]),
    );
    expect(sorted(await plain(nusrat))).toEqual(
      sorted([
        notice("Your ticket was accepted", first, null),
        notice("Your offer was declined", second, declined),
        notice("Your offer ran out", third, ignored),
      ]),
    );
  });

  it("drops a notice about a ticket that is no longer theirs", async () => {
    const { nusrat, arif, bela } = w.id;
    const event = await w.show();
    const { tickets } = await w.buy(nusrat, event, 2);
    const [ran, passed] = tickets;
    // The worker is late: the ticket went on before "it is still yours" or
    // "it is yours now" could be delivered.
    const old = await w.offer(nusrat, ran, address("arif"));
    await w.age(old, 49);
    await w.db.query(
      "update private.notification_jobs set run_at=now() where transfer_id=$1",
      [old.id],
    );
    await w.give(nusrat, ran, bela);
    await w.give(nusrat, passed, arif);
    await w.give(arif, passed, bela);
    const titles = async (user: string) =>
      (await w.inbox(user, event)).map(({ title }) => title);
    expect(await titles(nusrat)).not.toContain("Your offer ran out");
    expect(await titles(arif)).not.toContain("The ticket is yours");
    expect(
      (await titles(bela)).filter((title) => title === "The ticket is yours"),
    ).toHaveLength(2);
  });

  it("names an event in the inbox as it was sold, not as the host is renaming it", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 2);
    const [passed, offered] = booking.tickets;
    await w.give(nusrat, passed, arif);
    await w.offer(nusrat, offered, address("arif"));
    // Not approved yet, so nobody but the host and the reviewer may read it.
    await w.db.query("update public.events set title=$2 where id=$1", [
      event.id,
      "A name nobody approved",
    ]);
    await w.change(event, null);
    // The inbox here lists the notices with the name from when it was sold.
    const kinds = async (user: string) =>
      new Set((await w.inbox(user, event)).map(({ kind }) => kind));
    expect(await kinds(nusrat)).toEqual(
      new Set(["purchase", "transfer", "cancellation"]),
    );
    expect(await kinds(arif)).toEqual(new Set(["transfer", "cancellation"]));
  });

  it("reminds and informs a holder once, however many tickets they have (R7, R9)", async () => {
    const { nusrat, arif, bela } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 3);
    const [one, two, three] = booking.tickets;
    for (const ticket of [one, two]) await w.give(nusrat, ticket, arif);
    // Bela had one and gave it away, so there is nothing to remind Bela of.
    await w.give(nusrat, three, bela);
    await w.give(bela, three, arif);
    const kinds = async (user: string) =>
      (await w.inbox(user, event))
        .map(({ kind }) => kind)
        .filter((kind) => kind !== "transfer" && kind !== "purchase")
        .sort();
    await w.change(event, "2099-12-22T13:00:00Z");
    expect(await kinds(arif)).toEqual(["reschedule"]);
    const [moved] = (await w.inbox(arif, event)).filter(
      ({ kind }) => kind === "reschedule",
    );
    expect(moved).toMatchObject({
      title: "Session rescheduled",
      message: "The hall has no power.",
      booking_id: null,
      ticket_id: expect.any(String),
    });
    await w.remind(event);
    expect(await kinds(arif)).toEqual(["reminder", "reschedule"]);
    expect(await kinds(bela)).toEqual([]);
    // The buyer has none left, so no reminder either.
    expect(await kinds(nusrat)).not.toContain("reminder");
    await w.change(event, null);
    expect(await kinds(arif)).toEqual([
      "cancellation",
      "reminder",
      "reschedule",
    ]);
    // The buyer hears of it: the money is theirs.
    expect(await kinds(nusrat)).toContain("cancellation");
    expect(await kinds(bela)).toEqual([]);
  });

  it("reminds somebody again whose ticket came back (R7)", async () => {
    const { nusrat, arif, bela } = w.id;
    const reminders = async (user: string, event: Show) =>
      (await w.inbox(user, event)).filter(({ kind }) => kind === "reminder");
    // The buyer had nothing when the date changed, so nothing was queued.
    const event = await w.show();
    const [ticket] = (await w.buy(nusrat, event, 1)).tickets;
    await w.give(nusrat, ticket, arif);
    await w.change(event, "2099-12-22T13:00:00Z");
    await w.give(arif, ticket, nusrat);
    await w.remind(event);
    expect(await reminders(nusrat, event)).toHaveLength(1);
    expect(await reminders(arif, event)).toEqual([]);

    // The time for the reminder passed while somebody else had the ticket.
    const other = await w.show();
    const [second] = (await w.buy(nusrat, other, 1)).tickets;
    await w.give(nusrat, second, arif);
    await w.give(arif, second, bela);
    await w.remind(other);
    expect(await reminders(bela, other)).toHaveLength(1);
    expect(await reminders(arif, other)).toEqual([]);
    expect(await reminders(nusrat, other)).toEqual([]);
    for (const [from, to] of [
      [bela, arif],
      [arif, nusrat],
    ] as const) {
      await w.give(from, second, to);
      await w.remind(other);
      expect(await reminders(to, other)).toHaveLength(1);
    }
    // And nobody is reminded twice.
    await w.give(nusrat, second, bela);
    await w.remind(other);
    expect(await reminders(bela, other)).toHaveLength(1);
  });

  it("shows a holder no price, payment, promo code, booking or address (R8)", async () => {
    const { nusrat, arif } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, 2);
    await w.db.query(
      "update public.bookings set applied_promo_code='SECRET10' where id=$1",
      [booking.id],
    );
    const [ticket, other] = booking.tickets;
    const accepted = await w.give(nusrat, ticket, arif);
    const open = await w.offer(nusrat, other, address("arif"));
    const mine = await w.received(arif);
    const seen = JSON.stringify([
      await w.owned(arif, ticket),
      await w.read(arif, accepted),
      await w.read(arif, open),
      {
        offers: mine.offers.filter(({ id }) => id === open.id),
        tickets: mine.tickets.filter(({ id }) => id === ticket.id),
      },
      await w.inbox(arif, event),
      await w.door(event, (await w.owned(arif, ticket)).code),
    ]);
    const payment = await w.all<{ id: string }>(
      "select id from public.payment_attempts where booking_id=$1",
      [booking.id],
    );
    expect(seen).toContain(ticket.id);
    for (const secret of [
      booking.id,
      payment[0].id,
      nusrat,
      address("nusrat"),
      String(price),
      "SECRET10",
      ticket.code,
      other.code,
      other.id,
    ])
      expect(seen).not.toContain(secret);
    expect(seen).not.toMatch(/minor|price|promo|payment|customer|holder/);
  });

  it("lists 25 received tickets a page, the newest date first", async () => {
    const giver = await w.register("giver@example.test");
    const keeper = await w.register("keeper@example.test");
    const early = await w.show("2099-01-01T13:00:00Z");
    const late = await w.show("2099-02-01T13:00:00Z");
    const given = [
      ...(await w.buy(giver, early, 9)).tickets,
      ...(await w.buy(giver, late, 19)).tickets,
    ];
    for (const ticket of given) await w.give(giver, ticket, keeper);
    const [first, second, third] = await Promise.all(
      [1, 2, 3].map(async (page) => (await w.received(keeper, page)).tickets),
    );
    // One more than a page says that there is a next page.
    expect(first).toHaveLength(26);
    expect(second).toHaveLength(3);
    expect(third).toEqual([]);
    const pages = [...first.slice(0, 25), ...second];
    expect(new Set(pages.map(({ id }) => id)).size).toBe(28);
    const starts = pages.map(({ starts_at }) => Date.parse(starts_at));
    expect(starts).toEqual([...starts].sort((a, b) => b - a));
    // Somebody without a name has none, and no address instead of it.
    expect(first[0].transfer.received_from).toBeNull();
    expect(JSON.stringify(pages)).not.toContain("giver@");
  });

  it("opens four functions to people who are signed in, and nothing else", async () => {
    const { nusrat } = w.id;
    const { tickets } = await w.buy(nusrat, await w.show(), 1);
    const offer = await w.offer(nusrat, tickets[0], address("arif"));
    const calls: [string, unknown[]][] = [
      ["offer_ticket", [tickets[0].id, address("bela")]],
      ["ticket_transfer", [offer.id]],
      ["respond_to_transfer", [offer.id, "cancel"]],
      ["received_tickets", [1]],
    ];
    for (const [name, values] of calls) {
      for (const role of ["anon", "service_role"])
        await expect(w.call(null, name, values, role)).rejects.toEqual(
          code("42501"),
        );
      // Signed in as nobody, which PostgREST should never let happen.
      await expect(w.call(null, name, values, "authenticated")).rejects.toEqual(
        code("42501"),
      );
    }
    expect((await w.read(nusrat, offer)).state).toBe("pending");

    for (const role of ["anon", "authenticated", "service_role"])
      for (const sql of [
        "select * from private.ticket_transfers",
        "delete from private.ticket_transfers",
        "update private.ticket_transfers set state='canceled'",
        "select code from public.tickets",
        "update public.tickets set holder_id=null",
      ])
        await expect(
          w.as(role === "authenticated" ? nusrat : null, sql, [], role),
        ).rejects.toEqual(code("42501"));

    // Everything that the migration made or replaced: no way around the four.
    const before = await open(files[files.indexOf(latest) - 1]);
    type Fn = {
      name: string;
      source: string;
      config: string[] | null;
      definer: boolean;
      anon: boolean;
      signed_in: boolean;
      service: boolean;
    };
    const functions = `
      select p.oid::regprocedure::text as name, p.prosrc as source, p.proconfig as config, p.prosecdef as definer,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as signed_in,
        has_function_privilege('service_role', p.oid, 'execute') as service
      from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)`;
    const old = new Map(
      (await before.all<Fn>(functions)).map((fn) => [fn.name, fn]),
    );
    await before.db.close();
    const entry =
      /^(private\.)?(offer_ticket|ticket_transfer|respond_to_transfer|received_tickets)\(/;
    let added = 0;
    for (const fn of await w.all<Fn>(functions)) {
      const then = old.get(fn.name);
      const rights = [fn.anon, fn.signed_in, fn.service];
      if (then)
        // A replaced function is as open as it was.
        expect([fn.name, ...rights, fn.definer]).toEqual([
          fn.name,
          then.anon,
          then.signed_in,
          then.service,
          then.definer,
        ]);
      else {
        added++;
        expect([fn.name, ...rights]).toEqual([
          fn.name,
          false,
          entry.test(fn.name),
          false,
        ]);
        if (entry.test(fn.name))
          expect([fn.name, fn.definer]).toEqual([
            fn.name,
            fn.name.startsWith("private."),
          ]);
      }
      if (!then || then.source !== fn.source)
        expect([fn.name, fn.config]).toEqual([fn.name, ['search_path=""']]);
    }
    expect(added).toBeGreaterThanOrEqual(8);
  });
});

describe("bookings from before the migration", () => {
  it("look the same after it, and still work", async () => {
    const w = await open(files[files.indexOf(latest) - 1]);
    const { nusrat, arif, bela } = w.id;
    const calm = await w.show();
    const quiet = await w.buy(nusrat, calm, 3);
    await w.door(calm, quiet.tickets[2].code);
    const event = await w.show();
    const moved = await w.buy(nusrat, event, 2);
    const theirs = await w.buy(bela, event, 1);
    await w.change(event, "2099-12-22T13:00:00Z");
    const jobs = () =>
      w.all<object>(
        "select id, recipient, occurrence, kind, booking_id, waitlist_id, revision, title, message, state, run_at from private.notification_jobs order by id",
      );
    const look = async () => ({
      quiet: await w.tickets(nusrat, quiet),
      moved: await w.tickets(nusrat, moved),
      theirs: await w.tickets(bela, theirs),
      single: await w.owned(nusrat, quiet.tickets[0]),
      care: await w.care(nusrat, moved),
      calmCare: await w.care(nusrat, quiet),
      bookings: await w.call(nusrat, "confirmed_bookings", [1]),
      operations: await w.operations(event),
      jobs: await jobs(),
    });
    const before = await look();
    expect(before.care.schedule?.decision).toBe("pending");
    expect(before.jobs.length).toBeGreaterThan(5);

    await w.apply(latest);

    const after = await look();
    const extended = (list: Ticket[], id: string, refusal: unknown = null) =>
      list.map((ticket) => ({
        ...ticket,
        event_id: id,
        transfer: {
          refusal: ticket.checked_in_at
            ? "This ticket has been used."
            : refusal,
          offer: null,
          passed_to: null,
          received_from: null,
        },
      }));
    const hold = expect.stringMatching(/date/);
    expect(after).toEqual({
      ...before,
      quiet: extended(before.quiet, calm.id),
      moved: extended(before.moved, event.id, hold),
      theirs: extended(before.theirs, event.id, hold),
      single: extended([before.single], calm.id)[0],
      operations: {
        ...before.operations,
        server_now: expect.any(String),
        sessions: before.operations.sessions.map((session) => ({
          ...session,
          passed_on: 0,
        })),
      },
    });

    // The open question can still be answered, both ways.
    await w.call(nusrat, "accept_reschedule", [
      moved.id,
      after.care.schedule!.id,
    ]);
    const [ticket, other] = await w.tickets(nusrat, moved);
    expect(ticket.code).toMatch(/^[0-9A-F]{32}$/);
    const back = await w.refund(bela, theirs);
    await w.settle(back, "succeeded");
    expect((await w.owned(bela, theirs.tickets[0])).status).toBe("canceled");

    // Notices that were waiting arrive, and so do reminders.
    const kinds = async (user: string, show: Show) =>
      (await w.inbox(user, show)).map(({ kind }) => kind).sort();
    await w.remind(event);
    await w.remind(calm);
    expect(await kinds(nusrat, event)).toEqual([
      "purchase",
      "reminder",
      "reschedule",
    ]);
    expect(await kinds(nusrat, calm)).toEqual(["purchase", "reminder"]);

    // Old codes open the door, and old tickets can be passed on.
    expect((await w.door(calm, quiet.tickets[0].code)).status).toBe("accepted");
    expect((await w.door(calm, quiet.tickets[2].code)).status).toBe(
      "already_checked_in",
    );
    await w.give(nusrat, ticket, arif);
    expect(await w.door(event, ticket.code)).toEqual({
      status: "invalid",
      reason: "transferred",
    });
    const held = await w.owned(arif, ticket);
    expect((await w.door(event, held.code)).status).toBe("accepted");
    expect((await w.door(event, other.code)).status).toBe("accepted");
    await w.db.close();
  });
});
