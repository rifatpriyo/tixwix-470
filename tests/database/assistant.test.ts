import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  code,
  functionRights,
  openWorld,
  type Show,
  type World,
} from "../support/world";

// F27, docs/assistant.md, on embedded PostgreSQL.
type Entry = { id: string; title: string; published: boolean };
type Known = {
  refund_policy: { refund_percent: number };
  free: { session_id: string; category_id: string; free: number }[];
  entries: { title: string }[];
};

describe("what the assistant knows, on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });
  const write = (
    event: Show,
    title: string,
    { body = "Ask at the door.", published = true, id = null, host = "" } = {},
  ) =>
    w.call<Entry>(host || w.id.host, "save_knowledge", [
      event.id,
      id,
      "rule",
      title,
      body,
      published,
    ]);
  const ask = (event: Show, question: string, who = w.id.nusrat) =>
    w.call<Known>(who, "ask_assistant", [event.id, question]);
  const titles = async (...asked: Parameters<typeof ask>) =>
    (await ask(...asked)).entries.map(({ title }) => title);
  const forget = () => w.all("delete from private.assistant_questions");

  it("lets only the event's own host read and change entries", async () => {
    const event = await w.show();
    const { id } = await write(event, "Bags");
    for (const host of [w.id.rival, w.id.nusrat]) {
      const refused = host === w.id.rival ? code("P0002") : code("42501");
      await expect(write(event, "Mine", { host })).rejects.toEqual(refused);
      await expect(w.call(host, "event_knowledge", [event.id])).rejects.toEqual(
        refused,
      );
      await expect(
        w.call(host, "delete_knowledge", [event.id, id]),
      ).rejects.toEqual(refused);
    }
    // Nor through an event of their own.
    const other = await w.show({ host: w.id.rival });
    await expect(
      w.call(w.id.rival, "delete_knowledge", [other.id, id]),
    ).rejects.toEqual(code("P0002"));
    expect(
      await w.call(w.id.host, "event_knowledge", [event.id]),
    ).toMatchObject([{ title: "Bags" }]);
    // 40 for an event, and not one more.
    for (let n = 2; n <= 40; n++) await write(event, `Entry ${n}`);
    await expect(write(event, "Entry 41")).rejects.toEqual(code("PT409"));
  });

  it("finds published entries of this event, and fills up when few match", async () => {
    await forget();
    const event = await w.show();
    await write(event, "Parking", { body: "Cars park behind the hall." });
    await write(event, "Food", { body: "No food inside." });
    await write(event, "Parking for staff", { published: false });
    await write(await w.show(), "Parking elsewhere");
    expect(await titles(event, "Where can I park my car?")).toEqual([
      "Parking",
      "Food",
    ]);
    expect((await titles(event, "গাড়ি কোথায় রাখব?")).sort()).toEqual([
      "Food",
      "Parking",
    ]);
    for (let n = 1; n <= 9; n++) await write(event, `Parking rule ${n}`);
    const many = await titles(event, "parking & 'cars' | (");
    expect(many).toHaveLength(8);
    expect(many).not.toContain("Food");
    expect(await ask(event, "How many are left?")).toMatchObject({
      refund_policy: { refund_percent: expect.any(Number) },
      free: [{ session_id: event.sessions[0], free: 100 }],
    });
  });

  it("tells about a private event only to who may see it", async () => {
    await forget();
    const event = await w.show();
    await write(event, "Dress code");
    await w.all("update public.events set visibility='private' where id=$1", [
      event.id,
    ]);
    await expect(ask(event, "What to wear?")).rejects.toEqual(code("P0002"));
    // A question that is refused is not counted either.
    expect(await w.all("select 1 from private.assistant_questions")).toEqual(
      [],
    );
    await w.call(w.id.host, "invite_guest", [
      event.id,
      "nusrat@example.test",
      1,
      new Date(Date.now() + 3_600_000).toISOString(),
    ]);
    expect(await titles(event, "What to wear?")).toEqual(["Dress code"]);
  });

  it("stops at 5 questions a minute, 30 a day and 500 for everybody", async () => {
    await forget();
    const event = await w.show();
    const asked = (who: string, count: number, ago: string) =>
      w.all(
        "insert into private.assistant_questions(account_id,asked_at) select $1, now()-$3::interval from generate_series(1,$2::int)",
        [who, count, ago],
      );
    for (let n = 0; n < 5; n++) await ask(event, "Is it loud?");
    await expect(ask(event, "Is it loud?")).rejects.toEqual(
      expect.objectContaining({
        code: "PT429",
        message: expect.stringContaining("within a minute"),
      }),
    );
    // Somebody else has their own count.
    await asked(w.id.arif, 29, "2 hours");
    await ask(event, "Is it loud?", w.id.arif);
    await expect(ask(event, "Is it loud?", w.id.arif)).rejects.toEqual(
      expect.objectContaining({
        code: "PT429",
        message: expect.stringContaining("30 questions"),
      }),
    );
    // Yesterday is over.
    await forget();
    await asked(w.id.arif, 600, "25 hours");
    await ask(event, "Is it loud?", w.id.arif);
    await asked(w.id.stranger, 499, "3 hours");
    await expect(ask(event, "Is it loud?", w.id.bela)).rejects.toEqual(
      expect.objectContaining({
        code: "PT429",
        message: expect.stringContaining("enough for today"),
      }),
    );
  });

  it("opens four functions to signed-in people, and no table", async () => {
    const open = (await functionRights(w)).filter(
      (fn) =>
        /knowledge|assistant|free_places/.test(fn.name) &&
        (fn.anon || fn.service || fn.signed_in),
    );
    expect(open.filter((fn) => fn.anon || fn.service)).toEqual([]);
    expect(
      [
        ...new Set(open.map((fn) => fn.name.replace(/^private\.|\(.*/g, ""))),
      ].sort(),
    ).toEqual([
      "ask_assistant",
      "delete_knowledge",
      "event_knowledge",
      "save_knowledge",
    ]);
    expect(
      await w.all(
        "select has_table_privilege(r,t,'select,insert,update,delete') as open from unnest(array['private.event_knowledge','private.assistant_questions']) t, unnest(array['anon','authenticated','service_role']) r",
      ),
    ).toEqual(Array(6).fill({ open: false }));
  });
});
