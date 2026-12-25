import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Figures, HostReport, ReportRow } from "@/lib/reports";
import {
  address,
  code,
  functionRights,
  migrations,
  openWorld,
  people,
  type Person,
  type Show,
  type World,
} from "../support/world";

// The rules R1 to R8 of docs/host-reports/PLAN.md, on embedded PostgreSQL. The
// expected numbers are worked out by hand, never with the formula being tested.
const latest = "20261226090000_host_reports.sql";
const none: Figures = {
  sold: 0,
  gross_minor: 0,
  discount_minor: 0,
  paid_minor: 0,
  refunded: 0,
  refunded_minor: 0,
  net_minor: 0,
  attended: 0,
};
const figures = Object.keys(none) as (keyof Figures)[];
type Period = {
  event?: Show | string | null;
  session?: string | null;
  from?: string | null;
  to?: string | null;
};
const december = { from: "2026-12-01", to: "2026-12-31" };

describe("host reports on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  const values = ({ event = null, session = null, from, to }: Period) => [
    typeof event === "string" ? event : (event?.id ?? null),
    session,
    from === undefined ? december.from : from,
    to === undefined ? december.to : to,
  ];
  /** All of it, over as many pages as it takes. */
  async function rowsOf(period: Period, user = w.id.host) {
    const found: ReportRow[] = [];
    for (let page = 1; ; page++) {
      const rows = await w.call<ReportRow[]>(user, "host_report_rows", [
        ...values(period),
        page,
      ]);
      found.push(...rows.slice(0, 5000));
      if (rows.length <= 5000) return found;
    }
  }
  /** A report in this file is never read without this: every part of it, and the
      rows of the export, have to add up to the totals (R1). */
  async function report(period: Period, user = w.id.host) {
    const answer = await w.call<HostReport>(
      user,
      "host_report",
      values(period),
    );
    const rows = await rowsOf(period, user);
    const parts: [string, Partial<Figures>[] | null][] = [
      ["days", answer.days],
      ["events", answer.events],
      ["categories", answer.categories],
      ["sessions", answer.sessions],
      [
        "rows",
        rows.map((row) => ({
          sold: row.kind === "sale" ? 1 : 0,
          gross_minor: row.price_minor ?? 0,
          discount_minor: row.discount_minor ?? 0,
          paid_minor: row.kind === "sale" ? row.amount_minor : 0,
          refunded: row.kind === "refund" ? 1 : 0,
          refunded_minor: row.kind === "refund" ? -row.amount_minor : 0,
          net_minor: row.amount_minor,
          attended: row.kind === "check_in" ? 1 : 0,
        })),
      ],
    ];
    for (const [name, list] of parts) {
      if (!list) continue;
      for (const figure of figures)
        expect(
          [name, figure, list.reduce((sum, x) => sum + (x[figure] ?? 0), 0)],
          "a part does not add up to the totals",
        ).toEqual([name, figure, answer.totals[figure]]);
    }
    const { totals } = answer;
    expect(totals.paid_minor).toBe(totals.gross_minor - totals.discount_minor);
    expect(totals.net_minor).toBe(totals.paid_minor - totals.refunded_minor);
    for (const { now, canceled_at } of answer.sessions ?? [])
      if (!canceled_at)
        expect(now.sold + now.held + now.remaining).toBe(now.capacity);
    // One or the other, never both.
    expect(answer.events === null).toBe(answer.event_id !== null);
    expect(answer.categories === null).toBe(answer.event_id === null);
    expect(answer.sessions === null).toBe(answer.event_id === null);
    return { ...answer, rows };
  }

  it("shares a discount as a refund does, to the last paisa (R1, R4)", async () => {
    const { nusrat } = w.id;
    // 3 x 333.33 less 100.00 is 899.99 paid. A third of that is 299.9966…, so
    // the running sums 299.99, 599.99 and 899.99 give 299.99, 300.00, 300.00.
    const event = await w.show({ tickets: [["Standing", 33333, 100]] });
    await w.promo(event, "fixed", 10000);
    const booking = await w.buy(nusrat, event, {
      tickets: [[0, 3]],
      promo: "SAVE",
      at: "2026-12-10T06:00:00Z",
    });
    const shares = [29999, 30000, 30000];
    const { options } = await w.care(nusrat, booking);
    expect(options.map((o) => o.paid_minor)).toEqual(shares);

    const sold = await report({ event });
    expect(sold.totals).toEqual({
      ...none,
      sold: 3,
      gross_minor: 99999,
      discount_minor: 10000,
      paid_minor: 89999,
      net_minor: 89999,
    });
    expect(
      sold.rows.map((row) => [row.admission_number, row.amount_minor]).sort(),
    ).toEqual(shares.map((share, i) => [i + 1, share]));
    expect(sold.rows[0]).toEqual({
      at: "2026-12-10T06:00:00+00:00",
      kind: "sale",
      event_title: event.title,
      starts_at: "2099-12-20T13:00:00+00:00",
      category_name: "Standing",
      label: "Standing",
      admission_number: expect.any(Number),
      price_minor: 33333,
      discount_minor: expect.any(Number),
      amount_minor: expect.any(Number),
    });

    // The first one goes back: exactly what the buyer was offered for it.
    const back = await w.refund(nusrat, booking, [booking.tickets[0]]);
    expect(back.amount_minor).toBe(29999);
    await w.settle(back, "succeeded", "2026-12-12T06:00:00Z");
    expect((await report({ event })).totals).toEqual({
      sold: 3,
      gross_minor: 99999,
      discount_minor: 10000,
      paid_minor: 89999,
      refunded: 1,
      refunded_minor: 29999,
      net_minor: 60000,
      attended: 0,
    });
  });

  it("agrees with the refund offer for ticket types of different prices (R4)", async () => {
    const { arif } = w.id;
    const event = await w.show({
      tickets: [
        ["Front", 100001, 50],
        ["Back", 33334, 50],
        ["Free", 0, 50],
      ],
    });
    await w.promo(event, "percent", 7);
    const booking = await w.buy(arif, event, {
      tickets: [
        [0, 2],
        [1, 3],
        [2, 1],
      ],
      promo: "SAVE",
      at: "2026-12-10T06:00:00Z",
    });
    // 2 x 1000.01 + 3 x 333.34 = 3000.04. Seven percent, rounded down, is 210.00.
    const { totals, rows, categories } = await report({ event });
    expect(totals).toMatchObject({
      sold: 6,
      gross_minor: 300004,
      discount_minor: 21000,
      paid_minor: 279004,
    });
    const { options } = await w.care(arif, booking);
    const sorted = (list: number[]) => list.sort((a, b) => a - b);
    expect(sorted(rows.map((row) => row.amount_minor))).toEqual(
      sorted(options.map((option) => option.paid_minor)),
    );
    expect(categories!.map((c) => [c.name, c.sold, c.gross_minor])).toEqual([
      ["Front", 2, 200002],
      ["Back", 3, 100002],
      ["Free", 1, 0],
    ]);
  });

  it("counts a refund only when the money went back, and shows an open one alone (R2, R5)", async () => {
    const { nusrat } = w.id;
    const event = await w.show();
    const booking = await w.buy(nusrat, event, {
      tickets: [[0, 4]],
      at: "2026-12-03T06:00:00Z",
    });
    const [open, failed, done, unsure] = booking.tickets;
    const sold = { ...none, sold: 4, gross_minor: 200000, paid_minor: 200000 };

    const waiting = await w.refund(nusrat, booking, [open]);
    expect(await report({ event })).toMatchObject({
      totals: { ...sold, net_minor: 200000 },
      open_refunds: { tickets: 1, amount_minor: 50000 },
      sessions: [{ now: { sold: 4, refund_pending: 1, remaining: 96 } }],
    });
    await w.settle(await w.refund(nusrat, booking, [failed]), "failed");
    await w.settle(await w.refund(nusrat, booking, [unsure]), "uncertain");
    await w.settle(
      await w.refund(nusrat, booking, [done]),
      "succeeded",
      "2026-12-04T06:00:00Z",
    );
    const mixed = await report({ event });
    expect(mixed.totals).toEqual({
      ...sold,
      refunded: 1,
      refunded_minor: 50000,
      net_minor: 150000,
    });
    // The one that failed is an ordinary ticket again.
    expect(mixed.open_refunds).toEqual({ tickets: 2, amount_minor: 100000 });
    expect(mixed.sessions![0].now).toEqual({
      capacity: 100,
      sold: 3,
      held: 0,
      remaining: 97,
      refund_pending: 2,
      attended: 0,
    });
    // Also in the report about all events, and in no other event's.
    expect((await report({})).open_refunds.tickets).toBeGreaterThanOrEqual(2);
    expect((await report({ event: await w.show() })).open_refunds).toEqual({
      tickets: 0,
      amount_minor: 0,
    });

    // Its day is when it succeeded, whatever touched the refund afterwards.
    await w.settle(waiting, "succeeded", "2026-12-06T06:00:00Z");
    await w.all("update private.refunds set updated_at=now() where id=$1", [
      waiting.id,
    ]);
    expect(
      (await report({ event })).days.map((d) => [d.day, d.refunded]),
    ).toEqual([
      ["2026-12-03", 0],
      ["2026-12-04", 1],
      ["2026-12-06", 1],
    ]);
  });

  it("counts a refund without money as a refunded ticket (R4)", async () => {
    const { nusrat } = w.id;
    const event = await w.show({ tickets: [["Free", 0, 10]] });
    const booking = await w.buy(nusrat, event, {
      tickets: [[0, 2]],
      at: "2026-12-03T06:00:00Z",
    });
    const { state, id } = await w.refund(nusrat, booking, [booking.tickets[0]]);
    expect(state).toBe("succeeded");
    await w.all(
      "update private.refund_history set created_at='2026-12-03T07:00Z' where refund_id=$1",
      [id],
    );
    expect((await report({ event })).totals).toEqual({
      ...none,
      sold: 2,
      refunded: 1,
    });
  });

  it("uses Dhaka days, whatever time zone the database is in (R2, R3)", async () => {
    const { nusrat } = w.id;
    const event = await w.show();
    // Midnight between 1 and 2 December in Dhaka is 18:00 on the 1st in UTC.
    const late = { tickets: [[0, 1]] as [number, number][] };
    await w.buy(nusrat, event, { ...late, at: "2026-12-01T17:59:59.999Z" });
    await w.buy(nusrat, event, { ...late, at: "2026-12-01T18:00:00Z" });
    // The first and the last moment of a period, and one on either side of it.
    await w.buy(nusrat, event, { ...late, at: "2026-11-30T17:59:59.999Z" });
    const second = await w.buy(nusrat, event, {
      tickets: [[0, 1]],
      at: "2026-11-30T18:00:00Z",
    });
    for (const zone of ["UTC", "America/New_York", "Asia/Dhaka"]) {
      await w.db.exec(`set timezone to '${zone}'`);
      const both = await report({
        event,
        from: "2026-12-01",
        to: "2026-12-02",
      });
      expect(both.days.map((d) => [d.day, d.sold])).toEqual([
        ["2026-12-01", 2],
        ["2026-12-02", 1],
      ]);
      for (const [day, sold] of [
        ["2026-11-30", 1],
        ["2026-12-01", 2],
        ["2026-12-02", 1],
        ["2026-12-03", 0],
      ] as const)
        expect((await report({ event, from: day, to: day })).totals.sold).toBe(
          sold,
        );
    }
    await w.db.exec("set timezone to 'UTC'");

    // Money that goes back in January lowers January, below zero.
    await w.settle(
      await w.refund(nusrat, second),
      "succeeded",
      "2026-12-31T18:00:00Z",
    );
    expect((await report({ event })).totals.refunded).toBe(0);
    expect(
      (await report({ event, from: "2027-01-01", to: "2027-01-01" })).totals,
    ).toEqual({
      ...none,
      refunded: 1,
      refunded_minor: 50000,
      net_minor: -50000,
    });
    // A period in which nothing happened.
    const quiet = await report({ event, from: "2024-02-29", to: "2024-03-01" });
    expect(quiet.totals).toEqual(none);
    expect(quiet).toMatchObject({ days: [], categories: [], rows: [] });
    expect(quiet.sessions).toHaveLength(1);
    expect(quiet.sessions![0]).not.toHaveProperty("sold");
  });

  it("does not count a refunded ticket as an attendee (R5)", async () => {
    const { nusrat } = w.id;
    const event = await w.show();
    const { tickets } = await w.buy(nusrat, event, {
      tickets: [[0, 2]],
      at: "2026-12-03T06:00:00Z",
    });
    for (const ticket of tickets)
      await w.enter(event, ticket, { at: "2026-12-20T13:00:00Z" });
    const full = await report({ event });
    expect(full.totals.attended).toBe(2);
    expect(full.sessions![0].now.attended).toBe(2);
    expect(full.days.map((d) => [d.day, d.sold, d.attended])).toEqual([
      ["2026-12-03", 2, 0],
      ["2026-12-20", 0, 2],
    ]);
    expect(full.rows.at(-1)).toMatchObject({
      kind: "check_in",
      amount_minor: 0,
      price_minor: null,
      discount_minor: null,
    });
    // The site cannot refund a used ticket. Whoever does it by hand is covered.
    await w.all("update public.tickets set status='canceled' where id=$1", [
      tickets[0].id,
    ]);
    const after = await report({ event });
    expect(after.totals.attended).toBe(1);
    expect(after.sessions![0].now).toMatchObject({ sold: 1, attended: 1 });
  });

  it("counts a hall right now, and changes nothing by looking (R6, R8)", async () => {
    const { host, admin, nusrat, arif, bela, stranger } = w.id;
    const draft = await w.call<{ id: string; version: number }>(
      host,
      "save_event",
      [
        null,
        null,
        {
          title: "Two Storeys High",
          description: "A play.",
          category: "other",
          venue_name: "Hall",
          address: "1 Road",
          city: "Dhaka",
          starts_at: "2099-12-20T19:00:00+06:00",
          ends_at: "2099-12-20T21:00:00+06:00",
          ticket_name: "Stalls",
          price_minor: 80000,
          capacity: 1,
        },
      ],
    );
    const [{ id: stalls }] = await w.all<{ id: string }>(
      "select id from public.event_ticket_categories where event_id=$1",
      [draft.id],
    );
    // 2 x 5 less one blocked is 9, and 1 x 4 less one blocked is 3.
    await w.call(host, "save_seating", [
      draft.id,
      draft.version,
      {
        categories: [
          { id: stalls, name: "Stalls", price_minor: 80000 },
          { name: "Balcony", price_minor: 50000 },
        ],
        sections: [
          {
            name: "Stalls",
            category: 0,
            rows: 2,
            columns: 5,
            accessible: ["A1"],
            blocked: ["B5"],
          },
          {
            name: "Balcony",
            category: 1,
            level: "balcony",
            rows: 1,
            columns: 4,
            blocked: ["A4"],
          },
        ],
      },
    ]);
    const [{ id: standing }] = await w.all<{ id: string }>(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity,position) values($1,'Standing',20000,7,9) returning id",
      [draft.id],
    );
    const [{ id: session }] = await w.all<{ id: string }>(
      "select id from public.event_sessions where event_id=$1",
      [draft.id],
    );
    for (const [user, action] of [
      [host, "submit"],
      [admin, "publish"],
    ]) {
      const [{ version }] = await w.all<{ version: number }>(
        "select version from public.events where id=$1",
        [draft.id],
      );
      await w.call(user, "transition_event", [draft.id, version, action, null]);
    }
    const event: Show = {
      id: draft.id,
      title: "Two Storeys High",
      sessions: [session],
      categories: [standing],
    };
    const seats = new Map(
      (
        await w.all<{ id: string; name: string }>(
          "select id, section || ' ' || label as name from public.event_seats where event_id=$1",
          [event.id],
        )
      ).map((seat) => [seat.name, seat.id]),
    );
    const now = async () => (await report({ event })).sessions![0].now;
    const empty = {
      capacity: 19,
      sold: 0,
      held: 0,
      remaining: 19,
      refund_pending: 0,
      attended: 0,
    };
    expect(await now()).toEqual(empty);

    // Sold: an accessible seat, one in the balcony and two people standing.
    await w.buy(nusrat, event, {
      seats: [seats.get("Stalls A1")!, seats.get("Balcony A1")!],
      tickets: [[0, 2]],
    });
    expect(await now()).toEqual({ ...empty, sold: 4, remaining: 15 });
    // Held: a seat, and one person standing. Then a seat whose time ran out.
    const kept = await w.hold(arif, event, {
      seats: [seats.get("Stalls A2")!],
      tickets: [[0, 1]],
    });
    const lost = await w.hold(bela, event, {
      seats: [seats.get("Stalls A3")!, seats.get("Stalls A4")!],
    });
    expect(await now()).toEqual({ ...empty, sold: 4, held: 4, remaining: 11 });
    await w.all(
      "update public.bookings set expires_at=now()-interval '1 second' where id=$1",
      [lost.id],
    );
    expect(await now()).toEqual({ ...empty, sold: 4, held: 2, remaining: 13 });
    // Nobody swept it up on the way (R8).
    const state = (booking: { id: string }) =>
      w.all("select state from public.bookings where id=$1", [booking.id]);
    expect(await state(lost)).toEqual([{ state: "pending" }]);

    // Four people can still stand. Five wait, and get an offer when one leaves.
    await w.call(stranger, "join_waitlist", [session, standing, 5]);
    expect((await now()).held).toBe(2);
    await w.call(arif, "reservation", [kept.id, true]);
    expect(
      await w.all(
        "select state from private.waitlist_entries where session_id=$1",
        [session],
      ),
    ).toEqual([{ state: "offered" }]);
    expect(await now()).toEqual({ ...empty, sold: 4, held: 5, remaining: 10 });

    // Reading takes no transaction number, so it wrote nothing and locked no row.
    const writes = await w.db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        host,
      ]);
      const values = [event.id, december.from, december.to];
      await tx.query("select public.host_report($1,null,$2,$3)", values);
      await tx.query("select public.host_report_rows($1,null,$2,$3,1)", values);
      return tx.query<{ number: string | null }>(
        "select pg_current_xact_id_if_assigned()::text as number",
      );
    });
    expect(writes.rows).toEqual([{ number: null }]);
  });

  it("follows tickets that were passed on, moved or canceled (R1, R2)", async () => {
    const { nusrat } = w.id;
    const event = await w.show({
      sessions: [
        ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
        ["2099-12-21T13:00:00Z", "2099-12-21T15:00:00Z"],
        ["2099-12-22T13:00:00Z", null],
      ],
    });
    const at = "2026-12-05T06:00:00Z";
    const first = await w.buy(nusrat, event, { tickets: [[0, 2]], at });
    const moved = await w.buy(nusrat, event, {
      session: 1,
      tickets: [[0, 1]],
      at,
    });
    const gone = await w.buy(nusrat, event, {
      session: 2,
      tickets: [[0, 3]],
      at,
    });
    // Arif has the ticket now, and is the one who comes. It was sold once.
    const theirs = await w.give("nusrat", first.tickets[0], "arif");
    await w.enter(event, theirs, { at: "2026-12-20T13:00:00Z" });
    await w.change(event, 1, "2099-12-28T13:00:00Z");
    await w.change(event, 2, null);
    const some = await w.refund(nusrat, gone, [gone.tickets[0]]);
    await w.settle(some, "succeeded", "2026-12-06T06:00:00Z");

    const all = await report({ event });
    expect(all.totals).toEqual({
      ...none,
      sold: 6,
      gross_minor: 300000,
      paid_minor: 300000,
      refunded: 1,
      refunded_minor: 50000,
      net_minor: 250000,
      attended: 1,
    });
    expect(
      all.sessions!.map((s) => [
        s.id,
        s.starts_at,
        s.sold,
        s.now.sold,
        s.canceled_at !== null,
      ]),
    ).toEqual([
      [event.sessions[0], "2099-12-20T13:00:00+00:00", 2, 2, false],
      [event.sessions[2], "2099-12-22T13:00:00+00:00", 3, 2, true],
      [event.sessions[1], "2099-12-28T13:00:00+00:00", 1, 1, false],
    ]);
    // The export names the date a session has now.
    expect(
      all.rows.filter((r) => r.starts_at === "2099-12-28T13:00:00+00:00"),
    ).toHaveLength(1);
    expect(moved.tickets).toHaveLength(1);

    // One session alone, and the filter offers all three.
    const one = await report({ event, session: event.sessions[2] });
    expect(one.totals).toMatchObject({ sold: 3, refunded: 1, attended: 0 });
    expect(one.sessions!.map((s) => s.id)).toEqual([event.sessions[2]]);
    expect(
      one.choices.find((c) => c.id === event.id)!.sessions!.map((s) => s.id),
    ).toEqual([event.sessions[0], event.sessions[2], event.sessions[1]]);
    expect(one.session_id).toBe(event.sessions[2]);
  });

  it("reports all events together, also ones that are not public now", async () => {
    const { rival, nusrat } = w.id;
    const [a, b, draft] = [
      await w.show({ host: rival, title: "A night" }),
      await w.show({ host: rival, title: "B night" }),
      await w.show({ host: rival, title: "Never sold" }),
    ];
    const at = "2026-12-05T06:00:00Z";
    await w.buy(nusrat, a, { tickets: [[0, 1]], at });
    await w.buy(nusrat, b, { tickets: [[0, 2]], at });
    for (const event of [b, draft])
      await w.all("update public.events set status='draft' where id=$1", [
        event.id,
      ]);
    const all = await report({}, rival);
    expect(all.totals.sold).toBe(3);
    expect(all.events!.map((e) => [e.title, e.sold])).toEqual([
      ["A night", 1],
      ["B night", 2],
    ]);
    expect(all).toMatchObject({
      event_id: null,
      session_id: null,
      ...december,
      generated_at: expect.any(String),
    });
    // A draft that never sold anything is nothing to report about.
    expect(all.choices).toEqual([
      { id: a.id, title: "A night", sessions: null },
      { id: b.id, title: "B night", sessions: null },
    ]);
  });

  it("gives 5000 rows a page, oldest first, and one more when there are more", async () => {
    const { rival, nusrat } = w.id;
    const event = await w.show({
      host: rival,
      title: "Stadium",
      tickets: [["Stand", 10000, 100000]],
    });
    // 251 bookings of 20 tickets, written straight into the tables.
    await w.db.transaction(async (tx) => {
      await tx.exec("set local session_replication_role=replica");
      await tx.query(
        `with made as (
          insert into public.bookings(customer_id,event_id,session_id,idempotency_key,request,expires_at,total_minor,state,
            confirmed_at,confirmed_event_title,confirmed_venue,confirmed_starts_at)
          select $1,$2,$3,gen_random_uuid(),'{}',now(),200000,'confirmed',
            '2026-12-07T06:00Z'::timestamptz+n*interval '1 second','Stadium','',now()
          from generate_series(1,251) n returning id
        ), paid as (
          insert into public.payment_attempts(booking_id,idempotency_key,quote_version,state,currency,subtotal_minor,discount_minor,expires_at)
          select id,gen_random_uuid(),1,'succeeded','BDT',200000,0,now() from made
        ), items as (
          insert into public.booking_items(booking_id,category_id,label,category_name,quantity,unit_price_minor)
          select id,$4,'Stand','Stand',20,10000 from made returning id
        )
        insert into public.tickets(item_id,admission_number)
        select id,n from items cross join generate_series(1,20) n`,
        [nusrat, event.id, event.sessions[0], event.categories[0]],
      );
    });
    const page = (number: number) =>
      w.call<ReportRow[]>(rival, "host_report_rows", [
        ...values({ event }),
        number,
      ]);
    const [first, second, third] = [
      await page(1),
      await page(2),
      await page(3),
    ];
    expect([first.length, second.length, third.length]).toEqual([5001, 20, 0]);
    // The row too many is the first of the next page.
    expect(second[0]).toEqual(first[5000]);
    const days = [...first.slice(0, 5000), ...second].map((row) => row.at);
    expect(days).toEqual([...days].sort());
    expect((await report({ event }, rival)).totals).toMatchObject({
      sold: 5020,
      net_minor: 50200000,
    });
  });

  it("answers only the approved host of the event (R7)", async () => {
    const { host, admin, nusrat, rival } = w.id;
    const event = await w.show();
    const foreign = await w.show({ host: rival });
    const both = ["host_report", "host_report_rows"] as const;
    const ask = (
      user: string | null,
      name: (typeof both)[number],
      period: Period,
      role?: string,
    ) =>
      w.call(
        user,
        name,
        [...values(period), ...(name === "host_report" ? [] : [1])],
        role,
      );
    for (const name of both) {
      for (const user of [admin, nusrat])
        for (const which of [event, null])
          await expect(ask(user, name, { event: which })).rejects.toEqual(
            code("42501"),
          );
      for (const role of ["anon", "service_role", "authenticated"])
        await expect(ask(null, name, { event }, role)).rejects.toEqual(
          code("42501"),
        );
      // Somebody else's event looks like one that does not exist.
      const words = async (event: Show | string) =>
        ask(host, name, { event }).then(
          () => "",
          (error: { code: string; message: string }) =>
            `${error.code} ${error.message}`,
        );
      expect(await words(foreign)).toMatch(/^P0002/);
      expect(await words(foreign)).toBe(await words(randomUUID()));
      for (const session of [foreign.sessions[0], randomUUID()])
        await expect(ask(host, name, { event, session })).rejects.toEqual(
          code("P0002"),
        );
    }
    // A host who lost the approval keeps the role for nothing.
    const former = w.id.stranger;
    await w.all(
      "insert into public.user_roles(user_id,role) values($1,'host')",
      [former],
    );
    await expect(ask(former, "host_report", {})).rejects.toEqual(code("42501"));
    await w.all(
      "delete from public.user_roles where user_id=$1 and role='host'",
      [former],
    );
    // An administrator who also hosts sees only what they host.
    await w.approve(admin);
    await w.all(
      "insert into public.user_roles(user_id,role) values($1,'host')",
      [admin],
    );
    expect((await report({}, admin)).totals).toEqual(none);
    await expect(ask(admin, "host_report", { event })).rejects.toEqual(
      code("P0002"),
    );
  });

  it("refuses a period that is no period (R3)", async () => {
    const { host } = w.id;
    const event = await w.show();
    for (const period of [
      { from: null },
      { to: null },
      { from: "2026-12-02", to: "2026-12-01" },
      { from: "2026-01-01", to: "2027-01-02" },
      { from: "-infinity", to: "infinity" },
      { from: "infinity", to: "infinity" },
      // The last day that PostgreSQL knows has no day after it.
      { from: "5874897-12-31", to: "5874897-12-31" },
      { event: null, session: event.sessions[0] },
    ] satisfies Period[])
      for (const name of ["host_report", "host_report_rows"])
        await expect(
          w.call(host, name, [
            ...values(period),
            ...(name === "host_report" ? [] : [1]),
          ]),
        ).rejects.toEqual(code("22023"));
    // 366 days are allowed, in a leap year and in another one.
    for (const [from, to] of [
      ["2028-01-01", "2028-12-31"],
      ["2026-01-01", "2027-01-01"],
    ])
      expect(await report({ event, from, to })).toMatchObject({ from, to });
  });

  it("names no customer, booking or ticket code (R7)", async () => {
    const event = await w.show();
    const { nusrat } = w.id;
    const booking = await w.buy(nusrat, event, { tickets: [[0, 3]] });
    const passed = await w.give("nusrat", booking.tickets[0], "arif");
    await w.enter(event, passed);
    await w.settle(
      await w.refund(nusrat, booking, [booking.tickets[1]]),
      "succeeded",
    );
    // Dhaka is six hours ahead of UTC, so its today can be a day further on.
    const day = (offset: number) =>
      new Date(Date.now() + 6 * 3600000 + offset * 86400000)
        .toISOString()
        .slice(0, 10);
    const period = { event, from: day(-1), to: day(0) };
    const text = JSON.stringify(await report(period));
    expect(JSON.parse(text).totals).toMatchObject({
      sold: 3,
      refunded: 1,
      attended: 1,
    });
    const tickets = await w.ticketsOf(nusrat, booking);
    for (const secret of [
      ...(["nusrat", "arif"] satisfies Person[]).flatMap((person) => [
        w.id[person],
        people[person],
        address(person),
      ]),
      booking.id,
      ...booking.tickets.flatMap(({ id, code }) => [id, code]),
      ...tickets.map(({ code }) => code).filter(Boolean),
      passed.code,
    ])
      expect(text).not.toContain(secret);
  });

  it("adds two functions for people who are signed in, and opens nothing else", async () => {
    const other = await openWorld(migrations[migrations.indexOf(latest) - 1]);
    const old = new Map(
      (await functionRights(other)).map((fn) => [fn.name, fn]),
    );
    await other.apply(latest);
    const entry = /^(private\.)?(host_report|host_report_rows)\(/;
    const added = [];
    for (const fn of await functionRights(other)) {
      const then = old.get(fn.name);
      if (then) {
        // It only adds: nothing that existed is different.
        expect(fn).toEqual(then);
        continue;
      }
      added.push(fn.name);
      const open = entry.test(fn.name);
      expect([fn.name, fn.anon, fn.signed_in, fn.service]).toEqual([
        fn.name,
        false,
        open,
        false,
      ]);
      expect([fn.name, fn.config]).toEqual([fn.name, ['search_path=""']]);
      expect([fn.name, fn.definer]).toEqual([
        fn.name,
        open && fn.name.startsWith("private."),
      ]);
      // A volatile function would see a newer state in each of its queries.
      expect([fn.name, fn.volatility]).toEqual([fn.name, "s"]);
    }
    expect(added.filter((name) => entry.test(name))).toHaveLength(4);
    await other.db.close();
  });
});
