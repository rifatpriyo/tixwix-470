import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  address,
  code,
  functionRights,
  migrations,
  openWorld,
  type Person,
  type Show,
  type World,
} from "../support/world";

// F22, docs/private-events.md, on embedded PostgreSQL. Two purchases at the same
// moment need two connections: they are in tests/native/private-events.mjs.
const latest = "20261228090000_private_events.sql";
type Invitation = {
  id: string;
  email: string;
  ticket_limit: number;
  reply_by: string;
  state: "open" | "accepted" | "declined" | "withdrawn" | "expired";
  answered_at: string | null;
  used: number;
};
type Guests = { places: number; promised: number; guests: Invitation[] };
const soon = () => new Date(Date.now() + 3_600_000).toISOString();
const says = (message: string | RegExp) =>
  expect.objectContaining({
    code: "PT409",
    message: expect.stringMatching(message),
  });
const notInvited = "Only guests who accepted an invitation";

describe("private events, on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  async function secret(places = 10, more: Parameters<World["show"]>[0] = {}) {
    const event = await w.show({
      tickets: [["Table", 50000, places]],
      ...more,
    });
    await w.all("update public.events set visibility='private' where id=$1", [
      event.id,
    ]);
    return event;
  }
  const invite = (
    event: Show,
    who: Person | string,
    limit: number | null = 2,
    by: string | null = soon(),
    host: Person = "host",
  ) =>
    w.call<Invitation>(w.id[host], "invite_guest", [
      event.id,
      who in w.id ? address(who as Person) : who,
      limit,
      by,
    ]);
  const answer = (who: Person, { id }: { id: string }, action = "accept") =>
    w.call<Invitation>(w.id[who], "respond_to_invitation", [id, action]);
  const withdraw = ({ id }: { id: string }, host: Person = "host") =>
    w.call<Invitation>(w.id[host], "withdraw_invitation", [id]);
  const guests = (event: Show, who: Person = "host") =>
    w.call<Guests>(w.id[who], "event_guests", [event.id, 1]);
  const own = (who: Person, event: Show) =>
    w.call<Invitation | null>(w.id[who], "my_invitation", [event.id]);
  /** Lets the time to reply be over. */
  const late = ({ id }: { id: string }) =>
    w.all(
      "update private.event_invitations set reply_by=now()-interval '1 second' where id=$1",
      [id],
    );
  const two = { tickets: [[0, 2]] as [number, number][] };
  const some = (n: number) => ({ tickets: [[0, n]] as [number, number][] });

  /** Everything through which somebody could find out about an event. */
  async function sees(who: Person | null, event: Show) {
    const user = who && w.id[who];
    const rows = async (sql: string) =>
      (await w.as(user, sql, [event.id])).length > 0;
    const works = (name: string, values: unknown[]) =>
      w.call(user, name, values).then(
        () => true,
        (error: { code: string }) => {
          expect(error.code, name).toBe("P0002");
          return false;
        },
      );
    const [poster] = await w.all<{ path: string }>(
      "insert into public.event_posters(event_id,path) values($1,$2) on conflict(event_id) do update set path=excluded.path returning path",
      [event.id, `${w.id.host}/${event.id}/a.webp`],
    );
    await w.all("delete from storage.objects where name=$1", [poster.path]);
    await w.all(
      "insert into storage.objects(bucket_id,name) values('event-posters',$1)",
      [poster.path],
    );
    const listed = async (name: string) =>
      (await w.call<{ total: number }>(user, name, [event.title])).total === 1;
    const all = {
      event: await rows("select 1 from public.event_details where id=$1"),
      session: await rows(
        "select 1 from public.event_sessions where event_id=$1",
      ),
      price: await rows(
        "select 1 from public.event_ticket_categories where event_id=$1",
      ),
      poster: await rows(
        "select 1 from public.event_posters where event_id=$1",
      ),
      picture:
        (
          await w.as(user, "select 1 from storage.objects where name=$1", [
            poster.path,
          ])
        ).length > 0,
      availability: await works("session_availability", [event.sessions[0]]),
      ratings: await works("event_ratings", [event.id, 1]),
      booking:
        (
          await w.as<{ word: string | null }>(
            user,
            "select private.event_booking($1) as word",
            [event.id],
          )
        )[0].word !== null,
      searched: await listed("search_events"),
      browsed: await listed("browse_events"),
    };
    const answers = new Set(Object.values(all));
    // Everything or nothing: a mixture is a leak or a broken page.
    expect([...answers], JSON.stringify(all)).toHaveLength(1);
    return all.event;
  }

  it("keeps every event public unless its host says otherwise", async () => {
    const event = await w.show();
    for (const who of [null, "stranger", "host", "admin"] as const)
      expect(await sees(who, event), String(who)).toBe(true);
    const [{ visibility }] = await w.as<{ visibility: string }>(
      null,
      "select visibility from public.event_details where id=$1",
      [event.id],
    );
    expect(visibility).toBe("public");
  });

  it("shows a private event to its host, administrators and guests only", async () => {
    const event = await secret();
    const open = await invite(event, "nusrat");
    const accepted = await invite(event, "arif");
    await answer("arif", accepted);
    for (const [who, expected] of [
      [null, false],
      ["stranger", false],
      ["rival", false],
      ["bela", false],
      ["host", true],
      ["admin", true],
      ["nusrat", true],
      ["arif", true],
    ] as const)
      expect(await sees(who, event), String(who)).toBe(expected);
    // An invitation that was declined, withdrawn or never answered shows nothing.
    await answer("nusrat", open, "decline");
    expect(await sees("nusrat", event)).toBe(false);
    await withdraw(accepted);
    expect(await sees("arif", event)).toBe(false);
    const unanswered = await invite(event, "bela");
    expect(await sees("bela", event)).toBe(true);
    await late(unanswered);
    expect(await sees("bela", event)).toBe(false);
  });

  it("asks for the confirmed address, whatever the account says about itself", async () => {
    const event = await secret();
    const invitation = await invite(event, "  Bela@Example.TEST ");
    expect(invitation.email).toBe(address("bela"));
    await w.all("update auth.users set email_confirmed_at=null where id=$1", [
      w.id.bela,
    ]);
    expect(await sees("bela", event)).toBe(false);
    await expect(answer("bela", invitation)).rejects.toEqual(code("P0002"));
    await w.all("update auth.users set email_confirmed_at=now() where id=$1", [
      w.id.bela,
    ]);
    expect(await sees("bela", event)).toBe(true);
  });

  it("goes back to nobody but its host as a draft", async () => {
    const event = await secret();
    await answer("nusrat", await invite(event, "nusrat"));
    await w.all("update public.events set status='draft' where id=$1", [
      event.id,
    ]);
    const seen = async (who: Person) =>
      (
        await w.as(
          w.id[who],
          "select 1 from public.event_details where id=$1",
          [event.id],
        )
      ).length;
    expect([await seen("nusrat"), await seen("host")]).toEqual([0, 1]);
    await expect(w.hold(w.id.nusrat, event, two)).rejects.toEqual(
      code("PT409"),
    );
  });

  it("sells to guests who accepted, and to nobody else", async () => {
    const event = await secret();
    const invitation = await invite(event, "nusrat");
    for (const who of ["stranger", "host", "nusrat"] as const)
      await expect(w.hold(w.id[who], event, two), who).rejects.toEqual(
        says(notInvited),
      );
    await answer("nusrat", invitation);
    const { tickets } = await w.buy(w.id.nusrat, event, two);
    expect(tickets).toHaveLength(2);
    // The ticket can be passed on. It opens the door, not the shop.
    await w.give("nusrat", tickets[0], "stranger");
    await expect(w.hold(w.id.stranger, event, some(1))).rejects.toEqual(
      says(notInvited),
    );
    expect(await sees("stranger", event)).toBe(false);
  });

  it("does not sell after an invitation was declined, withdrawn or expired", async () => {
    const event = await secret();
    const [declined, withdrawn, expired] = [
      await invite(event, "nusrat"),
      await invite(event, "arif"),
      await invite(event, "bela"),
    ];
    await answer("nusrat", declined, "decline");
    await answer("arif", withdrawn);
    await withdraw(withdrawn);
    await late(expired);
    for (const who of ["nusrat", "arif", "bela"] as const)
      await expect(w.hold(w.id[who], event, two), who).rejects.toEqual(
        says(notInvited),
      );
  });

  it("counts holds and tickets of every session towards the limit", async () => {
    const event = await secret(20, {
      sessions: [
        ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
        ["2099-12-21T13:00:00Z", "2099-12-21T15:00:00Z"],
      ],
    });
    const { id } = await invite(event, "nusrat", 4);
    await answer("nusrat", { id });
    const overLimit = says(
      /^This is over your limit\. Your invitation is for 4 tickets/,
    );
    await expect(w.hold(w.id.nusrat, event, some(5))).rejects.toEqual(
      overLimit,
    );
    const bought = await w.buy(w.id.nusrat, event, two);
    const held = await w.hold(w.id.nusrat, event, {
      session: 1,
      tickets: [[0, 2]],
    });
    expect((await own("nusrat", event))?.used).toBe(4);
    await expect(w.hold(w.id.nusrat, event, some(1))).rejects.toEqual(
      overLimit,
    );
    // Another guest is not affected.
    await answer("arif", await invite(event, "arif", 1));
    await w.buy(w.id.arif, event, some(1));

    // A hold whose time is over does not count, before anybody clears it away.
    await w.all(
      "update public.bookings set expires_at=now()-interval '1 second' where id=$1",
      [held.id],
    );
    expect((await own("nusrat", event))?.used).toBe(2);
    // A ticket that was paid back does not count. One in progress still does.
    const refund = await w.refund(w.id.nusrat, bought, [bought.tickets[0]]);
    expect((await own("nusrat", event))?.used).toBe(2);
    await w.settle(refund, "succeeded");
    expect((await own("nusrat", event))?.used).toBe(1);
    await expect(w.hold(w.id.nusrat, event, some(4))).rejects.toEqual(
      overLimit,
    );
    await w.hold(w.id.nusrat, event, some(3));
  });

  it("still answers a repeated request with the same booking", async () => {
    const event = await secret();
    await answer("nusrat", await invite(event, "nusrat", 1));
    const key = crypto.randomUUID();
    const ask = () =>
      w.call<{ id: string }>(w.id.nusrat, "create_reservation", [
        event.sessions[0],
        key,
        [],
        JSON.stringify([{ category_id: event.categories[0], quantity: 1 }]),
      ]);
    expect((await ask()).id).toBe((await ask()).id);
  });

  it("never promises more places than there are", async () => {
    const event = await secret(10);
    const first = await invite(event, "nusrat", 6);
    await expect(invite(event, "arif", 5)).rejects.toEqual(
      says("Not enough places: 4 left"),
    );
    const second = await invite(event, "arif", 4);
    await answer("arif", second);
    await expect(invite(event, "bela", 1)).rejects.toEqual(
      says("Not enough places: 0 left"),
    );
    expect(await guests(event)).toMatchObject({ places: 10, promised: 10 });

    // The time is over, so the places are free again without any clean-up.
    await late(first);
    expect(await guests(event)).toMatchObject({ places: 10, promised: 4 });
    await expect(answer("nusrat", first)).rejects.toEqual(
      says("The time to reply is over"),
    );
    const third = await invite(event, "bela", 6);
    await answer("bela", third, "decline");
    expect((await guests(event)).promised).toBe(4);
    await withdraw(second);
    expect((await guests(event)).promised).toBe(0);
    await invite(event, "stranger", 10);
  });

  it("counts seats that are for sale, in every session that takes place", async () => {
    const event = await secret(5, {
      sessions: [
        ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
        ["2099-12-21T13:00:00Z", "2099-12-21T15:00:00Z"],
      ],
    });
    expect((await guests(event)).places).toBe(10);
    await w.change(event, 1, null);
    expect((await guests(event)).places).toBe(5);
    const [{ id }] = await w.all<{ id: string }>(
      "insert into public.event_ticket_categories(event_id,name,price_minor,capacity,inventory_kind,position) values($1,'Seat',100,3,'numbered',1) returning id",
      [event.id],
    );
    await w.all(
      "insert into public.event_seats(event_id,category_id,section,row_label,row_index,seat_number,columns,label,blocked) select $1,$2,'Main','A',0,n,3,'A'||n,n=3 from generate_series(1,3) n",
      [event.id, id],
    );
    expect((await guests(event)).places).toBe(7);
  });

  it("invites the same address again only when the first invitation is over", async () => {
    const event = await secret();
    const first = await invite(event, "nusrat", 2);
    await expect(invite(event, "nusrat", 3)).rejects.toEqual(
      says("already has an invitation"),
    );
    await answer("nusrat", first, "decline");
    const again = await invite(event, "nusrat", 3);
    expect(again).toMatchObject({
      state: "open",
      ticket_limit: 3,
      answered_at: null,
    });
    await late(again);
    await invite(event, "nusrat", 1);
    expect((await guests(event)).guests).toHaveLength(1);
  });

  it("keeps an invitation while its guest has a hold or a ticket", async () => {
    const event = await secret();
    const invitation = await invite(event, "nusrat", 2);
    await answer("nusrat", invitation);
    const stays = says("holding or has bought tickets");
    const held = await w.hold(w.id.nusrat, event, some(1));
    await expect(withdraw(invitation)).rejects.toEqual(stays);
    await w.call(w.id.nusrat, "reservation", [held.id, true]);
    const bought = await w.buy(w.id.nusrat, event, some(1));
    await expect(withdraw(invitation)).rejects.toEqual(stays);
    await w.settle(await w.refund(w.id.nusrat, bought), "succeeded");
    expect((await withdraw(invitation)).state).toBe("withdrawn");
    // Withdrawing twice is the same as once.
    expect((await withdraw(invitation)).state).toBe("withdrawn");
    await expect(answer("nusrat", invitation)).rejects.toEqual(
      says("The host withdrew"),
    );
  });

  it("takes one answer, from the guest alone", async () => {
    const event = await secret();
    const invitation = await invite(event, "nusrat");
    for (const who of ["stranger", "host", "admin"] as const)
      await expect(answer(who, invitation), who).rejects.toMatchObject({
        code: expect.stringMatching(/^(P0002|42501)$/),
      });
    await expect(answer("nusrat", invitation, "maybe")).rejects.toEqual(
      code("22023"),
    );
    expect(await own("nusrat", event)).toMatchObject({
      id: invitation.id,
      state: "open",
      ticket_limit: 2,
      used: 0,
    });
    expect((await answer("nusrat", invitation)).state).toBe("accepted");
    expect((await answer("nusrat", invitation)).state).toBe("accepted");
    await expect(answer("nusrat", invitation, "decline")).rejects.toEqual(
      says("already been answered"),
    );
    // Who accepted in time stays invited when that time is over.
    await late(invitation);
    expect((await own("nusrat", event))?.state).toBe("accepted");
    await w.buy(w.id.nusrat, event, two);
  });

  it("does not hand an accepted invitation to a later owner of the address", async () => {
    const event = await secret();
    await answer("arif", await invite(event, "arif"));
    const swap = async (one: Person, email: string) =>
      w.all("update auth.users set email=$2 where id=$1", [w.id[one], email]);
    await swap("arif", "moved@example.test");
    await swap("stranger", address("arif"));
    try {
      expect(await sees("stranger", event)).toBe(false);
      await expect(w.hold(w.id.stranger, event, two)).rejects.toEqual(
        says(notInvited),
      );
    } finally {
      await swap("stranger", address("stranger"));
      await swap("arif", address("arif"));
    }
  });

  it("shows the guest list to the host of the event alone", async () => {
    const event = await secret();
    const invitation = await invite(event, "nusrat");
    for (const who of ["rival", "admin", "nusrat", "stranger"] as const) {
      const no = expect.objectContaining({
        code: expect.stringMatching(/^(P0002|42501)$/),
      });
      await expect(guests(event, who), who).rejects.toEqual(no);
      await expect(invite(event, "bela", 1, soon(), who), who).rejects.toEqual(
        no,
      );
      await expect(withdraw(invitation, who), who).rejects.toEqual(no);
    }
    for (const [name, values] of [
      ["event_guests", [event.id, 1]],
      ["my_invitation", [event.id]],
      ["withdraw_invitation", [invitation.id]],
      ["respond_to_invitation", [invitation.id, "accept"]],
    ] as const)
      await expect(w.call(null, name, [...values]), name).rejects.toEqual(
        code("42501"),
      );
    expect(await own("stranger", event)).toBeNull();
    await expect(
      w.as(w.id.host, "select * from private.event_invitations"),
    ).rejects.toEqual(code("42501"));
  });

  it("refuses an invitation that makes no sense", async () => {
    const event = await secret();
    for (const [who, limit, by] of [
      ["not an address", 1, soon()],
      ["", 1, soon()],
      ["bela", 0, soon()],
      ["bela", 21, soon()],
      ["bela", null, soon()],
      ["bela", 1, null],
      ["bela", 1, "2020-01-01T00:00:00Z"],
      ["bela", 1, "infinity"],
    ] as const)
      await expect(
        invite(event, who, limit, by),
        `${who} ${limit} ${by}`,
      ).rejects.toEqual(code("22023"));
    await expect(invite(await w.show(), "bela")).rejects.toEqual(
      says("This event is public"),
    );
  });

  it("has no waitlist", async () => {
    const event = await secret(1);
    await answer("nusrat", await invite(event, "nusrat", 1));
    await w.hold(w.id.nusrat, event, some(1));
    for (const who of ["nusrat", "stranger"] as const)
      await expect(
        w.call(w.id[who], "join_waitlist", [
          event.sessions[0],
          event.categories[0],
          1,
        ]),
      ).rejects.toEqual(says("no waitlist"));
  });

  it("lets the host choose, until somebody has held a ticket", async () => {
    const draft = (visibility?: string) => ({
      title: "Members' evening",
      description: "For members.",
      category: "other",
      venue_name: "Hall",
      address: "Dhanmondi",
      city: "Dhaka",
      starts_at: "2099-12-20T14:00:00+06:00",
      ends_at: "2099-12-20T16:00:00+06:00",
      ticket_name: "Entry",
      price_minor: 10000,
      capacity: 5,
      ...(visibility && { visibility }),
    });
    type Saved = {
      id: string;
      version: number;
      status: string;
      visibility: string;
    };
    const save = (event: Saved | null, visibility?: string) =>
      w.call<Saved>(w.id.host, "save_event", [
        event?.id ?? null,
        event?.version ?? null,
        JSON.stringify(draft(visibility)),
      ]);
    let event = await save(null);
    expect(event.visibility).toBe("public");
    event = await save(event, "private");
    expect(event.visibility).toBe("private");
    // A form from before knows nothing about it, and changes nothing.
    event = await save(event);
    expect(event.visibility).toBe("private");
    await expect(save(event, "secret")).rejects.toEqual(code("23514"));

    const move = (who: Person, action: string) =>
      w.call<Saved>(w.id[who], "transition_event", [
        event.id,
        event.version,
        action,
        null,
      ]);
    event = await move("host", "submit");
    expect(event.status).toBe("pending_review");
    event = await move("admin", "publish");
    // Changing it is an edit like any other: an administrator looks again.
    event = await save(event, "public");
    expect(event.status).toBe("draft");
    event = await save(event, "private");
    event = await move("host", "submit");
    event = await move("admin", "publish");

    const [{ session, category }] = await w.all<{
      session: string;
      category: string;
    }>(
      "select s.id session, c.id category from public.event_sessions s join public.event_ticket_categories c using(event_id) where event_id=$1",
      [event.id],
    );
    const show: Show = {
      id: event.id,
      title: "",
      sessions: [session],
      categories: [category],
    };
    await answer("nusrat", await invite(show, "nusrat"));
    const held = await w.hold(w.id.nusrat, show, some(1));
    await w.call(w.id.nusrat, "reservation", [held.id, true]);
    await expect(save(event, "public")).rejects.toEqual(
      says("cannot change between public and private"),
    );
    // Everything else can still be edited.
    expect((await save(event, "private")).visibility).toBe("private");
  });

  it("changes nothing for events from before, and opens only what it should", async () => {
    const other = await openWorld(migrations[migrations.indexOf(latest) - 1]);
    const event = await other.show();
    const before = await other.call(null, "session_availability", [
      event.sessions[0],
    ]);
    const old = new Map(
      (await functionRights(other)).map((fn) => [fn.name, fn]),
    );
    await other.apply(latest);
    const after = await other.call(null, "session_availability", [
      event.sessions[0],
    ]);
    const timeless = (answer: unknown) => ({
      ...(answer as object),
      server_now: null,
    });
    expect(timeless(after)).toEqual(timeless(before));
    const [row] = await other.as<{ visibility: string }>(
      null,
      "select visibility from public.event_details where id=$1",
      [event.id],
    );
    expect(row.visibility).toBe("public");

    const entry =
      /^(private\.)?(event_guests|invite_guest|withdraw_invitation|my_invitation|respond_to_invitation)\(/;
    const added = [];
    for (const fn of await functionRights(other)) {
      const then = old.get(fn.name);
      if (then) {
        // A replaced one has another body, and the same rights and settings.
        expect({ ...fn, source: "" }).toEqual({ ...then, source: "" });
        continue;
      }
      added.push(fn.name);
      const open = entry.test(fn.name);
      const policy = fn.name.startsWith("private.invited(");
      expect([fn.name, fn.anon, fn.signed_in, fn.service]).toEqual([
        fn.name,
        false,
        open || policy,
        false,
      ]);
      expect([fn.name, fn.config]).toEqual([fn.name, ['search_path=""']]);
      expect([fn.name, fn.definer]).toEqual([
        fn.name,
        (open && fn.name.startsWith("private.")) || policy,
      ]);
    }
    expect(added.filter((name) => entry.test(name))).toHaveLength(10);
    await other.db.close();
  });
});
