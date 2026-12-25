import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

// The rules R1 to R9 of docs/attendee-reviews/PLAN.md, on embedded PostgreSQL.
const latest = "20261227090000_attendee_ratings.sql";
type Own = {
  id: string;
  stars: number;
  body: string;
  created_at: string;
  updated_at: string;
  hidden_reason: string | null;
};
type Visit = {
  event_id: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  slug: string | null;
  review: Own | null;
};
type Average = { count: number; average: number | null };
type Ratings = Average & {
  spread: number[];
  organizer: Average;
  reviews: {
    id: string;
    stars: number;
    body: string;
    name: string | null;
    created_at: string;
    edited: boolean;
  }[];
};
type Case = {
  id: string;
  version: number;
  stars: number;
  body: string;
  hidden_reason: string | null;
  waiting: boolean;
  reports: { reason: string; note: string }[];
  decisions: { action: string; note: string; stars: number; body: string }[];
};
const notThere =
  "Only people who were let in at the door can review this event.";
const notOver = "You can review this event when it is over.";

describe("reviews by people who were there, on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });

  const save = (
    person: Person,
    event: Show | string,
    stars: number | null = 5,
    body: string | null = "",
  ) =>
    w.call<Own>(w.id[person], "save_rating", [
      typeof event === "string" ? event : event.id,
      stars,
      body,
    ]);
  const visits = (person: Person, page = 1) =>
    w.call<Visit[]>(w.id[person], "my_visits", [page]);
  const visit = async (person: Person, event: Show) =>
    (await visits(person)).filter(({ event_id }) => event_id === event.id);
  const read = (event: Show, page = 1, user: string | null = null) =>
    w.call<Ratings>(user, "event_ratings", [event.id, page]);
  const report = (
    person: Person,
    { id }: { id: string },
    reason = "offensive",
    note = "",
  ) => w.call(w.id[person], "report_rating", [id, reason, note]);
  const queue = (list: string, page = 1) =>
    w.call<Case[]>(w.id.admin, "rating_queue", [list, page]);
  const listed = async (list: string, { id }: { id: string }) =>
    (await queue(list)).find((one) => one.id === id);
  const decide = (
    { id }: { id: string },
    version: number,
    action: string,
    note = "",
    user = w.id.admin,
  ) => w.call<Case>(user, "decide_rating", [id, version, action, note]);
  const status = (event: Show, status: string) =>
    w.all("update public.events set status=$2 where id=$1", [event.id, status]);

  /** The session ran from three hours ago until an hour ago. */
  const end = (event: Show, session = 0) =>
    w.setTimes(event, session, "-3 hours", "-1 hour");
  /** Buys tickets and has the first of them let in. */
  async function attend(person: Person, event: Show, session = 0) {
    const bought = await w.buy(w.id[person], event, {
      session,
      tickets: [[0, 1]],
    });
    await w.enter(event, bought.tickets[0], { session });
    return bought;
  }
  /** An event that is over, and who was let in there. */
  async function past(visitors: Person[], host?: string) {
    const event = await w.show({ host });
    for (const person of visitors)
      if (host) {
        // The door of the world belongs to its first host.
        const { tickets } = await w.buy(w.id[person], event, {
          tickets: [[0, 1]],
        });
        await w.call(host, "check_in_ticket", [
          event.id,
          event.sessions[0],
          tickets[0].code,
        ]);
      } else await attend(person, event);
    await end(event);
    return event;
  }
  const refused = (promise: Promise<unknown>, message: string) =>
    expect(promise).rejects.toMatchObject({ code: "PT409", message });

  describe("who was there (R1, R2)", () => {
    it("wants a ticket that was used", async () => {
      const event = await w.show();
      await attend("nusrat", event);
      await w.buy(w.id.bela, event, { tickets: [[0, 1]] });
      await end(event);
      expect(await save("nusrat", event, 4, "Loud.")).toMatchObject({
        stars: 4,
        body: "Loud.",
        hidden_reason: null,
      });
      await refused(save("bela", event), notThere);
      await refused(save("stranger", event), notThere);
      expect(await visit("bela", event)).toEqual([]);
      expect(await visit("nusrat", event)).toHaveLength(1);
    });

    it("does not count a refunded ticket, and does count the used one beside it", async () => {
      const event = await w.show();
      const both = await w.buy(w.id.nusrat, event, { tickets: [[0, 2]] });
      const one = await w.buy(w.id.bela, event, { tickets: [[0, 1]] });
      await w.settle(
        await w.refund(w.id.nusrat, both, [both.tickets[1]]),
        "succeeded",
      );
      await w.settle(await w.refund(w.id.bela, one), "succeeded");
      await w.enter(event, both.tickets[0]);
      await end(event);
      await refused(save("bela", event), notThere);
      expect((await save("nusrat", event)).stars).toBe(5);
    });

    it("belongs to the holder of a ticket and not to who paid", async () => {
      const event = await w.show();
      const { tickets } = await w.buy(w.id.nusrat, event, {
        tickets: [[0, 1]],
      });
      await w.enter(event, await w.give("nusrat", tickets[0], "arif"));
      await end(event);
      await refused(save("nusrat", event), notThere);
      expect(await visit("nusrat", event)).toEqual([]);
      expect((await save("arif", event, 3)).stars).toBe(3);
    });

    it("counts both when a buyer went with a friend", async () => {
      const event = await w.show();
      const { tickets } = await w.buy(w.id.nusrat, event, {
        tickets: [[0, 2]],
      });
      const given = await w.give("nusrat", tickets[0], "arif");
      await w.enter(event, tickets[1]);
      await w.enter(event, given);
      await end(event);
      await save("nusrat", event, 5);
      await save("arif", event, 4);
      expect(await read(event)).toMatchObject({ count: 2, average: 4.5 });
    });

    it("gives one review for four used tickets, and for two sessions (R3)", async () => {
      const event = await w.show({
        sessions: [
          ["2099-12-20T13:00:00Z", "2099-12-20T15:00:00Z"],
          ["2099-12-21T13:00:00Z", "2099-12-21T15:00:00Z"],
        ],
      });
      const { tickets } = await w.buy(w.id.nusrat, event, {
        tickets: [[0, 4]],
      });
      for (const ticket of tickets) await w.enter(event, ticket);
      await attend("nusrat", event, 1);
      await refused(save("nusrat", event), notOver);
      // One of the two is enough.
      await end(event, 0);
      const first = await save("nusrat", event, 2, "Twice too many.");
      await end(event, 1);
      const second = await save("nusrat", event, 3);
      expect(second.id).toBe(first.id);
      expect(await visit("nusrat", event)).toHaveLength(1);
      expect(await read(event)).toMatchObject({ count: 1, average: 3 });
    });

    it("keeps a canceled session out, also after somebody was let in", async () => {
      const event = await w.show();
      await attend("nusrat", event);
      await w.change(event, 0, null);
      await end(event);
      await refused(save("nusrat", event), notThere);
      expect(await visit("nusrat", event)).toEqual([]);
    });

    it("is not for the host's own event (R5)", async () => {
      const event = await past(["host", "nusrat"]);
      await refused(save("host", event), "You cannot review your own event.");
      expect(await visit("host", event)).toEqual([]);
      await save("nusrat", event);
    });

    it("says the same about an event that does not exist", async () => {
      const draft = await w.show({ host: w.id.rival });
      await status(draft, "draft");
      await refused(save("nusrat", draft), notThere);
      await refused(save("nusrat", randomUUID()), notThere);
    });
  });

  describe("when it is over (R4)", () => {
    it("opens at the end of the session", async () => {
      const event = await w.show();
      await attend("nusrat", event);
      await refused(save("nusrat", event), notOver);
      await w.setTimes(event, 0, "-1 hour", "1 hour");
      await refused(save("nusrat", event), notOver);
      expect(await visit("nusrat", event)).toEqual([]);
      await w.setTimes(event, 0, "-1 hour", "-1 second");
      await save("nusrat", event);
      // It does not close.
      await w.setTimes(event, 0, "-900 days", "-899 days");
      await save("nusrat", event, 1);
    });

    it("opens at the start when nobody set an end", async () => {
      const event = await w.show({
        sessions: [["2099-12-20T13:00:00Z", null]],
      });
      await attend("nusrat", event);
      await w.setTimes(event, 0, "1 minute", null);
      await refused(save("nusrat", event), notOver);
      await w.setTimes(event, 0, "-1 second", null);
      await save("nusrat", event);
    });

    it("waits for a session that was moved after somebody was let in", async () => {
      const event = await w.show();
      await attend("nusrat", event);
      await w.change(event, 0, "2099-12-28T13:00:00Z");
      await refused(save("nusrat", event), notOver);
      await end(event);
      await save("nusrat", event);
    });
  });

  describe("what somebody writes (R3, R5)", () => {
    let event: Show;
    beforeAll(async () => {
      event = await past(["nusrat", "arif"]);
    });

    it("takes 1 to 5 stars", async () => {
      for (const stars of [0, 6, -1, null])
        await expect(save("nusrat", event, stars)).rejects.toEqual(
          code("22023"),
        );
      await expect(save("nusrat", randomUUID(), 0)).rejects.toEqual(
        code("22023"),
      );
      for (const stars of [1, 2, 3, 4, 5])
        expect((await save("nusrat", event, stars)).stars).toBe(stars);
    });

    it("takes up to 1000 characters, and none", async () => {
      const longest = "ঢ".repeat(998) + "🎉🎉";
      expect([...longest]).toHaveLength(1000);
      expect((await save("nusrat", event, 5, longest)).body).toBe(longest);
      await expect(save("nusrat", event, 5, `${longest}!`)).rejects.toEqual(
        code("22023"),
      );
      // White space around it is not part of it.
      expect((await save("nusrat", event, 5, ` \n${longest}\t `)).body).toBe(
        longest,
      );
      for (const empty of ["", "   ", " \n\t\r\n ", null])
        expect((await save("nusrat", event, 5, empty)).body).toBe("");
      const bangla = "খুব ভালো লেগেছে।\n\nআবার যাব।";
      expect((await save("nusrat", event, 5, bangla)).body).toBe(bangla);
    });

    it("changes nothing when it is sent again, and says when it was changed", async () => {
      const first = await save("arif", event, 4, "Good.");
      const mine = async () =>
        (await read(event)).reviews.find(({ id }) => id === first.id);
      expect(await mine()).toMatchObject({ stars: 4, edited: false });
      expect(await save("arif", event, 4, " Good. ")).toEqual(first);
      expect(await mine()).toMatchObject({ edited: false });
      const changed = await save("arif", event, 3, "Good.");
      expect(changed).toMatchObject({
        id: first.id,
        created_at: first.created_at,
        stars: 3,
      });
      expect(Date.parse(changed.updated_at)).toBeGreaterThan(
        Date.parse(first.updated_at),
      );
      expect(await mine()).toMatchObject({ stars: 3, edited: true });
      expect((await visit("arif", event))[0].review).toEqual(changed);
    });
  });

  describe("what people read (R6, R7)", () => {
    it("counts the stars", async () => {
      const event = await past(["nusrat", "arif", "bela"], w.id.rival);
      const none = { count: 0, average: null };
      expect(await read(event)).toEqual({
        ...none,
        spread: [0, 0, 0, 0, 0],
        organizer: none,
        reviews: [],
      });
      await save("nusrat", event, 5);
      expect(await read(event)).toMatchObject({ count: 1, average: 5 });
      await save("arif", event, 5);
      await save("bela", event, 1);
      // 11 / 3 = 3.666…
      expect(await read(event)).toMatchObject({
        count: 3,
        average: 3.7,
        spread: [1, 0, 0, 0, 2],
        organizer: { count: 3, average: 3.7 },
      });
    });

    it("counts an organizer's old event also when it is not public", async () => {
      const host = w.id.stranger;
      await w.approve(host);
      await w.all(
        "insert into public.user_roles(user_id,role) values($1,'host')",
        [host],
      );
      const bad = await past(["nusrat", "arif"], host);
      await save("nusrat", bad, 1);
      await save("arif", bad, 2);
      const next = await w.show({ host });
      const all = {
        count: 0,
        average: null,
        organizer: { count: 2, average: 1.5 },
      };
      expect(await read(next)).toMatchObject(all);
      for (const state of ["draft", "pending_review"]) {
        await status(bad, state);
        expect(await read(next)).toMatchObject(all);
        await expect(read(bad)).rejects.toEqual(code("P0002"));
        // The author still finds it, without a link.
        expect((await visit("nusrat", bad))[0]).toMatchObject({
          slug: null,
          event_title: bad.title,
          review: { stars: 1 },
        });
      }
      await status(bad, "published");
      expect(await read(bad)).toMatchObject({ count: 2, average: 1.5 });
      expect((await visit("nusrat", bad))[0].slug).toEqual(expect.any(String));
    });

    it("shows ten on a page, the newest first", async () => {
      const event = await past([]);
      const names: string[] = [];
      for (let i = 0; i < 12; i++) {
        const user = randomUUID();
        names.unshift(`Visitor ${i}`);
        await w.all(
          "insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values($1,$2,$3,now())",
          [user, `${user}@example.test`, { display_name: `Visitor ${i}` }],
        );
        // The door is not what this is about.
        await w.db.transaction(async (tx) => {
          await tx.exec("set local session_replication_role=replica");
          await tx.query(
            "insert into private.ratings(event_id,author_id,ticket_id,stars,created_at) values($1,$2,gen_random_uuid(),4,now()-make_interval(hours=>$3))",
            [event.id, user, 100 - i],
          );
        });
      }
      const first = await read(event);
      expect(first.count).toBe(12);
      // The eleventh only says that there is another page.
      expect(first.reviews.map(({ name }) => name)).toEqual(names.slice(0, 11));
      const second = await read(event, 2);
      expect(second.reviews.map(({ name }) => name)).toEqual(names.slice(10));
      expect((await read(event, 3)).reviews).toEqual([]);
      expect((await read(event, -4)).reviews).toEqual(first.reviews);
    });

    it("gives away nothing about the people (R6)", async () => {
      const event = await w.show();
      const booking = await w.buy(w.id.nusrat, event, { tickets: [[0, 2]] });
      const given = await w.give("nusrat", booking.tickets[0], "arif");
      await w.enter(event, given);
      await w.enter(event, booking.tickets[1]);
      await end(event);
      await save("nusrat", event, 4, "Great sound.");
      await save("arif", event, 5);
      await w.all("update public.profiles set display_name='' where id=$1", [
        w.id.arif,
      ]);
      const ratings = await read(event);
      await w.all("update public.profiles set display_name=$2 where id=$1", [
        w.id.arif,
        people.arif,
      ]);
      const text = JSON.stringify(ratings);
      expect(ratings.reviews.map(({ name }) => name)).toEqual([
        null,
        people.nusrat,
      ]);
      for (const secret of [
        w.id.nusrat,
        w.id.arif,
        w.id.host,
        address("nusrat"),
        address("arif"),
        booking.id,
        ...booking.tickets.flatMap(({ id, code }) => [id, code]),
        given.code,
      ])
        expect(text).not.toContain(secret);
      expect(Object.keys(ratings.reviews[0]).sort()).toEqual(
        ["id", "stars", "body", "name", "created_at", "edited"].sort(),
      );
      // Only the month is public: its first moment in Dhaka.
      const [{ month }] = await w.all<{ month: Date }>(
        "select date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka' as month",
      );
      for (const { created_at } of ratings.reviews)
        expect(new Date(created_at)).toEqual(month);
    });
  });

  describe("reporting (R8)", () => {
    it("is for everybody who is signed in, the host too, but not for one's own", async () => {
      const event = await past(["nusrat"]);
      const mine = await save("nusrat", event, 1, "The host is a fool.");
      expect(await listed("waiting", mine)).toBeUndefined();
      expect(await report("host", mine)).toEqual({ reported: true });
      expect(await report("bela", mine, "other", " Look. ")).toEqual({
        reported: true,
      });
      await refused(report("nusrat", mine), "This is your own review.");
      // It stays public until an administrator has read it.
      expect((await read(event)).count).toBe(1);
      const found = await listed("waiting", mine);
      expect(found).toMatchObject({
        version: 1,
        waiting: true,
        body: "The host is a fool.",
        reports: [
          { reason: "offensive", note: "" },
          { reason: "other", note: "Look." },
        ],
        decisions: [],
      });
      // Who sent it is not in it.
      for (const secret of [
        w.id.host,
        w.id.bela,
        w.id.nusrat,
        address("bela"),
        people.bela,
      ])
        expect(JSON.stringify(found)).not.toContain(secret);
    });

    it("counts one report for each person, the newest one", async () => {
      const event = await past(["nusrat"]);
      const mine = await save("nusrat", event);
      await report("bela", mine, "spam", "First.");
      await report("bela", mine, "private", "Second.");
      expect((await listed("waiting", mine))?.reports).toMatchObject([
        { reason: "private", note: "Second." },
      ]);
    });

    it("wants a reason, and a short note", async () => {
      const event = await past(["nusrat"]);
      const mine = await save("nusrat", event);
      for (const [reason, note] of [
        ["boring", ""],
        [null, ""],
        ["spam", "x".repeat(501)],
      ])
        await expect(
          w.call(w.id.bela, "report_rating", [mine.id, reason, note]),
        ).rejects.toEqual(code("22023"));
      await w.call(w.id.bela, "report_rating", [mine.id, "spam", null]);
    });

    it("says the same about a hidden one, one that is not public and none at all", async () => {
      const event = await past(["nusrat", "arif"]);
      const hidden = await save("nusrat", event);
      const open = await save("arif", event);
      await decide(hidden, 1, "hide", "Rude.");
      const words = (one: { id: string }) =>
        report("bela", one).then(
          () => "",
          (error: { code: string; message: string }) =>
            `${error.code} ${error.message}`,
        );
      expect(await words({ id: randomUUID() })).toMatch(/^P0002/);
      expect(await words(hidden)).toBe(await words({ id: randomUUID() }));
      await status(event, "draft");
      expect(await words(open)).toBe(await words({ id: randomUUID() }));
    });
  });

  describe("deciding (R8, R9)", () => {
    it("hides with a reason that the author reads, and shows it again", async () => {
      const event = await past(["nusrat", "arif"]);
      const bad = await save("nusrat", event, 1, "An insult.");
      await save("arif", event, 5);
      await report("bela", bad);
      for (const note of ["", "  ", "x".repeat(501)])
        await expect(decide(bad, 1, "hide", note)).rejects.toEqual(
          code("22023"),
        );
      expect(
        await decide(bad, 1, "hide", " Please write without insults. "),
      ).toMatchObject({
        waiting: false,
        hidden_reason: "Please write without insults.",
        reports: [],
      });
      expect(await read(event)).toMatchObject({
        count: 1,
        average: 5,
        spread: [0, 0, 0, 0, 1],
      });
      expect((await read(event)).organizer.count).toBeGreaterThan(0);
      expect(JSON.stringify(await read(event))).not.toContain("An insult.");
      expect((await visit("nusrat", event))[0].review).toMatchObject({
        body: "An insult.",
        hidden_reason: "Please write without insults.",
      });
      expect(await listed("waiting", bad)).toBeUndefined();
      expect(await listed("hidden", bad)).toMatchObject({ waiting: false });

      // The author improves it. It stays hidden, and waits for an administrator.
      const better = await save("nusrat", event, 2, "Too loud for me.");
      expect(better.hidden_reason).toBe("Please write without insults.");
      expect((await read(event)).count).toBe(1);
      for (const list of ["waiting", "hidden"])
        expect(await listed(list, bad)).toMatchObject({
          version: 2,
          waiting: true,
          body: "Too loud for me.",
          decisions: [{ action: "hide", body: "An insult.", stars: 1 }],
        });
      expect(await decide(bad, 2, "restore")).toMatchObject({
        hidden_reason: null,
        waiting: false,
      });
      expect(await read(event)).toMatchObject({ count: 2, average: 3.5 });
      expect(await listed("hidden", bad)).toBeUndefined();
    });

    it("can hide a changed one again, with another reason", async () => {
      const event = await past(["nusrat"]);
      const bad = await save("nusrat", event, 1, "An insult.");
      await decide(bad, 1, "hide", "Rude.");
      await save("nusrat", event, 1, "Another insult.");
      await expect(decide(bad, 2, "keep")).rejects.toEqual(code("PT409"));
      expect(await decide(bad, 2, "hide", "Still rude.")).toMatchObject({
        hidden_reason: "Still rude.",
        waiting: false,
      });
      expect(await listed("waiting", bad)).toBeUndefined();
      // Without a change an administrator can still think again.
      await decide(bad, 2, "restore");
      expect((await read(event)).count).toBe(1);
    });

    it("is about the words that the administrator read", async () => {
      const event = await past(["nusrat"]);
      const bad = await save("nusrat", event, 1, "First words.");
      await report("bela", bad);
      await save("nusrat", event, 1, "Second words.");
      for (const action of ["hide", "keep"])
        await refused(
          decide(bad, 1, action, "Rude."),
          "The author changed this review. Read it again.",
        );
      await expect(decide(bad, 3, "keep")).rejects.toEqual(code("PT409"));
      // The report about the first words still waits.
      expect(await listed("waiting", bad)).toMatchObject({
        version: 2,
        body: "Second words.",
        reports: [{ reason: "offensive" }],
      });
      await decide(bad, 2, "keep");
    });

    it("does not bring back a version that was kept", async () => {
      const event = await past(["nusrat"]);
      const fine = await save("nusrat", event, 1, "I did not like it.");
      await report("host", fine);
      expect(await decide(fine, 1, "keep")).toMatchObject({ waiting: false });
      for (const person of ["host", "bela", "stranger"] as const)
        expect(await report(person, fine)).toEqual({ reported: true });
      expect(await listed("waiting", fine)).toBeUndefined();
      // Other words are another matter.
      await save("nusrat", event, 1, "I hated it.");
      expect(await listed("waiting", fine)).toBeUndefined();
      await report("host", fine);
      expect(await listed("waiting", fine)).toMatchObject({
        version: 2,
        reports: [{ reason: "offensive" }],
        decisions: [{ action: "keep", body: "I did not like it." }],
      });
    });

    it("refuses a second decision about the same words", async () => {
      const event = await past(["nusrat", "arif"]);
      const [one, two] = [
        await save("nusrat", event),
        await save("arif", event),
      ];
      const late = "Another administrator has already decided.";
      await decide(one, 1, "keep");
      await refused(decide(one, 1, "hide", "Rude."), late);
      await refused(decide(one, 1, "keep"), late);
      await refused(decide(one, 1, "restore"), late);
      await decide(two, 1, "hide", "Rude.");
      await refused(decide(two, 1, "keep"), late);
      await refused(decide(two, 1, "hide", "Rude."), late);
      await decide(two, 1, "restore");
      await refused(decide(two, 1, "restore"), late);
    });

    it("records every decision with the words it was about", async () => {
      const event = await past(["nusrat"]);
      const one = await save("nusrat", event, 1, "One.");
      await decide(one, 1, "hide", "Rude.");
      await save("nusrat", event, 2, "Two.");
      const answer = await decide(one, 2, "restore", "Better.");
      expect(answer.decisions).toMatchObject([
        { action: "restore", note: "Better.", stars: 2, body: "Two." },
        { action: "hide", note: "Rude.", stars: 1, body: "One." },
      ]);
      expect(
        await w.all(
          "select admin_id, action, version, body from private.rating_decisions where rating_id=$1 order by id",
          [one.id],
        ),
      ).toEqual([
        { admin_id: w.id.admin, action: "hide", version: 1, body: "One." },
        { admin_id: w.id.admin, action: "restore", version: 2, body: "Two." },
      ]);
    });

    it("is not for the host of the event or the author, even as an administrator", async () => {
      const event = await past(["admin", "nusrat"]);
      const own = await save("admin", event, 5);
      const about = await save("nusrat", event, 1);
      const words =
        "Another administrator has to decide about your own event or review.";
      await refused(decide(own, 1, "keep"), words);
      await w.all(
        "insert into public.user_roles(user_id,role) values($1,'admin')",
        [w.id.host],
      );
      for (const one of [about, own])
        await refused(decide(one, 1, "hide", "Rude.", w.id.host), words);
      await w.all(
        "delete from public.user_roles where user_id=$1 and role='admin'",
        [w.id.host],
      );
      await decide(about, 1, "keep");
    });

    it("refuses what is no decision", async () => {
      const event = await past(["nusrat"]);
      const one = await save("nusrat", event);
      for (const action of ["delete", "", null])
        await expect(
          w.call(w.id.admin, "decide_rating", [one.id, 1, action, "x"]),
        ).rejects.toEqual(code("22023"));
      await expect(
        w.call(w.id.admin, "decide_rating", [one.id, null, "keep", ""]),
      ).rejects.toEqual(code("PT409"));
      await expect(decide({ id: randomUUID() }, 1, "keep")).rejects.toEqual(
        code("P0002"),
      );
    });
  });

  describe("everybody else", () => {
    it("is refused by role", async () => {
      const event = await past(["nusrat"]);
      const one = await save("nusrat", event);
      const calls: [name: string, values: unknown[]][] = [
        ["my_visits", [1]],
        ["save_rating", [event.id, 5, ""]],
        ["report_rating", [one.id, "spam", ""]],
        ["rating_queue", ["waiting", 1]],
        ["decide_rating", [one.id, 1, "keep", ""]],
      ];
      for (const [name, values] of calls)
        for (const role of ["anon", "service_role", "authenticated"])
          await expect(w.call(null, name, values, role)).rejects.toEqual(
            code("42501"),
          );
      await expect(
        w.call(null, "event_ratings", [event.id, 1], "service_role"),
      ).rejects.toEqual(code("42501"));
      for (const [name, values] of calls.slice(3))
        for (const person of ["nusrat", "host", "bela"] as const)
          await expect(w.call(w.id[person], name, values)).rejects.toEqual(
            code("42501"),
          );
      // Without the role of a customer there is nothing to have been to.
      await w.all(
        "delete from public.user_roles where user_id=$1 and role='customer'",
        [w.id.bela],
      );
      for (const [name, values] of calls.slice(0, 2))
        await expect(w.call(w.id.bela, name, values)).rejects.toEqual(
          code("42501"),
        );
      await w.all(
        "insert into public.user_roles(user_id,role) values($1,'customer')",
        [w.id.bela],
      );
    });

    it("cannot read or change the tables", async () => {
      for (const role of ["anon", "authenticated", "service_role"])
        for (const table of ["ratings", "rating_reports", "rating_decisions"])
          for (const sql of [
            `select * from private.${table}`,
            `delete from private.${table}`,
          ])
            await expect(
              w.as(role === "authenticated" ? w.id.admin : null, sql, [], role),
            ).rejects.toEqual(code("42501"));
    });

    it("finds six new functions, one of them open to everybody", async () => {
      const other = await openWorld(migrations[migrations.indexOf(latest) - 1]);
      const old = new Map(
        (await functionRights(other)).map((fn) => [fn.name, fn]),
      );
      await other.apply(latest);
      const entry =
        /^(private\.)?(my_visits|save_rating|event_ratings|report_rating|rating_queue|decide_rating)\(/;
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
          /event_ratings\(/.test(fn.name),
          open,
          false,
        ]);
        expect([fn.name, fn.config]).toEqual([fn.name, ['search_path=""']]);
        expect([fn.name, fn.definer]).toEqual([
          fn.name,
          open && fn.name.startsWith("private."),
        ]);
      }
      expect(added.filter((name) => entry.test(name))).toHaveLength(12);
      await other.db.close();
    });
  });

  it("lists what somebody has been to, the latest first", async () => {
    const [first, second, third] = [
      await past(["bela"]),
      await past(["bela"]),
      await past(["bela"]),
    ];
    await w.setTimes(second, 0, "-9 days", "-8 days");
    await w.setTimes(first, 0, "-30 minutes", "-20 minutes");
    await save("bela", third, 4);
    const mine = (await visits("bela")).filter(({ event_id }) =>
      [first, second, third].some(({ id }) => id === event_id),
    );
    expect(mine.map(({ event_id }) => event_id)).toEqual([
      first.id,
      third.id,
      second.id,
    ]);
    expect(mine.map(({ review }) => review?.stars)).toEqual([
      undefined,
      4,
      undefined,
    ]);
    expect(mine[0]).toEqual({
      event_id: first.id,
      event_title: first.title,
      venue_name: "",
      starts_at: expect.any(String),
      slug: expect.any(String),
      review: null,
    });
  });
});
