import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  code,
  functionRights,
  openWorld,
  type Person,
  type Show,
  type World,
} from "../support/world";

// F16, docs/email-notices.md, on embedded PostgreSQL. Two workers at the same
// moment are in tests/native/post-purchase.mjs.
type Email = { id: string; to: string; title: string; event_title: string };
type Row = {
  id: string;
  kind: string;
  state: string;
  attempts: number;
  error_code: string | null;
};

describe("emails of notices, on embedded PostgreSQL", () => {
  let w: World;
  beforeAll(async () => {
    w = await openWorld();
  });
  afterAll(async () => {
    await w?.db.close();
  });
  const live = (who: Person) =>
    w.all("update auth.users set email=$2 where id=$1", [
      w.id[who],
      `${who}@people.tixwix`,
    ]);
  beforeEach(async () => {
    await w.all("delete from private.notice_emails");
    await live("nusrat");
  });
  const deliver = () => w.service("deliver_notices", [100]);
  const claim = (limit = 50) =>
    w.service<Email[]>("claim_notice_emails", [limit]);
  const finish = (id: string, error: string | null = null) =>
    w.service<string | null>("finish_notice_email", [id, error]);
  const rows = (event: Show) =>
    w.all<Row>(
      "select m.job_id as id, j.kind, m.state, m.attempts, m.error_code from private.notice_emails m join private.notification_jobs j on j.id=m.job_id where j.event_id=$1 order by j.kind",
      [event.id],
    );
  const one = { tickets: [[0, 1]] as [number, number][] };
  const buy = async (who: Person = "nusrat") => {
    const event = await w.show();
    return { event, booking: await w.buy(w.id[who], event, one) };
  };

  it("makes one email of a notice, however often it is triggered", async () => {
    const { event, booking } = await buy();
    // The same trigger again, as when the payment service repeats itself.
    await w.all(
      "select private.enqueue_notice(b.customer_id,b.event_id,b.session_id,b.id::text,'purchase',b.id,null,1,'Again','Again') from public.bookings b where b.id=$1",
      [booking.id],
    );
    await deliver();
    await deliver();
    const emails = await claim();
    expect(emails).toMatchObject([
      {
        to: "nusrat@people.tixwix",
        title: "Purchase confirmed",
        event_title: event.title,
      },
    ]);
    expect(await claim()).toEqual([]);
    expect(await finish(emails[0].id)).toBe("sent");
    // A second answer about the same email changes nothing.
    expect(await finish(emails[0].id, "ETIMEDOUT")).toBeNull();
    await deliver();
    expect(await claim()).toEqual([]);
    expect(await rows(event)).toMatchObject([{ state: "sent", attempts: 1 }]);
  });

  it("sends no reminder of a canceled event", async () => {
    const due = (event: Show) =>
      w.all(
        "update private.notification_jobs set run_at=now() where event_id=$1 and kind='reminder'",
        [event.id],
      );
    // One was canceled before its reminder came, and one just after.
    const { event: before } = await buy();
    await due(before);
    await w.change(before, 0, null);
    const { event: after } = await buy();
    await due(after);
    await deliver();
    await w.change(after, 0, null);
    await deliver();
    const titles = (await claim()).map(
      ({ title, event_title }) => `${event_title}: ${title}`,
    );
    expect(titles.sort()).toEqual(
      [before, after]
        .flatMap(({ title }) => [
          `${title}: Purchase confirmed`,
          `${title}: Session canceled`,
        ])
        .sort(),
    );
    expect(
      (await rows(before)).filter(({ kind }) => kind === "reminder"),
    ).toEqual([]);
    expect(await rows(after)).toContainEqual(
      expect.objectContaining({
        kind: "reminder",
        state: "skipped",
        error_code: "NOT_CURRENT",
      }),
    );
  });

  it("skips made-up and unconfirmed accounts, and old notices", async () => {
    const set = async (email: string, confirmed = true) => {
      await w.all(
        "update auth.users set email=$2, email_confirmed_at=case when $3 then now() end where id=$1",
        [w.id.arif, email, confirmed],
      );
      const { event } = await buy("arif");
      await deliver();
      expect(await claim(), email).toEqual([]);
      return (await rows(event))[0];
    };
    for (const email of [
      "tixwix-demo-customer-01@people.tixwix",
      "arif@example.com",
      "arif@mail.example.org",
      "Arif@Example.NET",
      "arif@a.example",
      "arif@a.test",
      "arif@a.invalid",
      "arif@a.localhost",
    ])
      expect(await set(email), email).toMatchObject({
        state: "skipped",
        attempts: 0,
        error_code: "MADE_UP",
      });
    expect(await set("arif@people.tixwix", false)).toMatchObject({
      state: "skipped",
      error_code: "UNCONFIRMED",
    });
    // The worker was off for a day, so this one reaches the inbox late.
    const { event } = await buy();
    await w.all(
      "update private.notification_jobs set run_at=now()-interval '25 hours' where event_id=$1 and kind='purchase'",
      [event.id],
    );
    await deliver();
    expect(await claim()).toEqual([]);
    expect(await rows(event)).toMatchObject([
      { state: "skipped", error_code: "TOO_OLD" },
    ]);
  });

  it("tries again after 1, 5, 30 and 120 minutes, and then gives up", async () => {
    const { event } = await buy();
    await deliver();
    for (const minutes of [1, 5, 30, 120]) {
      const [{ id }] = await claim();
      expect(await finish(id, "SMTP_421")).toBe("queued");
      expect(await claim()).toEqual([]);
      const [{ wait }] = await w.all<{ wait: number }>(
        "select round(extract(epoch from run_at-now())/60)::int as wait from private.notice_emails where job_id=$1",
        [id],
      );
      expect(wait).toBe(minutes);
      await w.all(
        "update private.notice_emails set run_at=now() where job_id=$1",
        [id],
      );
    }
    const [{ id }] = await claim();
    expect(await finish(id, "SMTP_550 <nusrat@people.tixwix>")).toBe("failed");
    expect(await claim()).toEqual([]);

    // One whose worker stopped may have arrived, so it is not sent again.
    const { event: other } = await buy();
    await deliver();
    expect(await claim()).toHaveLength(1);
    await w.all(
      "update private.notice_emails set claimed_at=now()-interval '16 minutes' where state='sending'",
    );
    expect(await claim()).toEqual([]);
    expect(await rows(other)).toMatchObject([
      { state: "failed", attempts: 1, error_code: "WORKER_STOPPED" },
    ]);

    const failures = await w.call<Row[]>(
      w.id.admin,
      "notice_email_failures",
      [1],
    );
    expect(failures).toHaveLength(2);
    expect(failures).toContainEqual(
      expect.objectContaining({ id, kind: "purchase", attempts: 5 }),
    );
    expect(JSON.stringify(failures)).not.toContain("@");
    expect(await rows(event)).toMatchObject([{ state: "failed", attempts: 5 }]);
  });

  it("takes at most 400 in 24 hours", async () => {
    await buy();
    await deliver();
    await buy();
    await deliver();
    const [{ id }] = await claim(1);
    const earlier = (attempts: number, ago: string) =>
      w.all(
        "update private.notice_emails set state='sent', attempts=$2, claimed_at=now()-$3::interval where job_id=$1",
        [id, attempts, ago],
      );
    await earlier(400, "23 hours");
    expect(await claim()).toEqual([]);
    await earlier(400, "25 hours");
    expect(await claim()).toHaveLength(1);
  });

  it("lets only the worker take emails, and only administrators see failures", async () => {
    for (const who of [null, w.id.nusrat, w.id.host, w.id.admin]) {
      await expect(w.call(who, "claim_notice_emails", [1])).rejects.toEqual(
        code("42501"),
      );
      await expect(
        w.call(who, "finish_notice_email", [w.id.nusrat, null]),
      ).rejects.toEqual(code("42501"));
    }
    for (const who of [null, w.id.nusrat, w.id.host])
      await expect(w.call(who, "notice_email_failures", [1])).rejects.toEqual(
        code("42501"),
      );
    const open = (await functionRights(w)).filter(({ name }) =>
      /notice_email|email_refusal/.test(name),
    );
    expect(open.filter((fn) => fn.anon)).toEqual([]);
    const names = (list: typeof open) =>
      [
        ...new Set(
          list.map(({ name }) => name.replace(/^private\.|\(.*/g, "")),
        ),
      ].sort();
    expect(names(open.filter((fn) => fn.service))).toEqual([
      "claim_notice_emails",
      "finish_notice_email",
    ]);
    expect(names(open.filter((fn) => fn.signed_in))).toEqual([
      "notice_email_failures",
      "notice_emails_ready",
    ]);
    expect(
      await w.all(
        "select has_table_privilege(r,'private.notice_emails','select,insert,update,delete') as open from unnest(array['anon','authenticated','service_role']) r",
      ),
    ).toEqual(Array(3).fill({ open: false }));
  });
});
