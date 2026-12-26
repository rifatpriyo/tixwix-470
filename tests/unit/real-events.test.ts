import { describe, expect, it } from "vitest";
import { hosts, realEvents } from "../../scripts/real-events.mjs";

const day = 86_400_000;
// Late evening in Dhaka, when the UTC date is still the day before.
const now = Date.parse("2026-12-26T23:30:00+06:00");
const events = realEvents(now);

describe("real events", () => {
  it("are 40 with names of their own and a known host", () => {
    expect(events).toHaveLength(40);
    for (const field of ["key", "title"] as const)
      expect(new Set(events.map((event) => event[field])).size).toBe(40);
    for (const event of events) expect(hosts).toHaveProperty(event.host);
  });
  it("start tomorrow or later and end within eight weeks", () => {
    for (const { sessions, title, past } of events) {
      const starts = sessions.map((one) => one.starts_at);
      expect(starts, title).toEqual([...new Set(starts)].sort());
      expect(sessions.length, title).toBeLessThanOrEqual(20);
      expect(Date.parse(starts[0]), title).toBeGreaterThan(now);
      expect(Date.parse(starts.at(-1)!), title).toBeLessThan(now + 58 * day);
      // An evening that is over took place in the two months before.
      if (past) {
        expect(Date.parse(past.ends_at), title).toBeLessThan(now);
        expect(Date.parse(past.starts_at), title).toBeGreaterThan(
          now - 61 * day,
        );
      }
    }
    expect(events.filter(({ past }) => past)).toHaveLength(5);
  });
  it("never share a hall at the same time", () => {
    for (const when of ["sessions", "past"] as const) {
      const all = events.flatMap((event) =>
        (when === "past" ? [event.past] : event.sessions).flatMap((time) =>
          time
            ? [{ hall: event.venue.join("|"), title: event.title, time }]
            : [],
        ),
      );
      for (const a of all)
        for (const b of all)
          if (a !== b && a.hall === b.hall)
            expect(
              a.time.ends_at <= b.time.starts_at ||
                b.time.ends_at <= a.time.starts_at,
              `${a.title} and ${b.title}`,
            ).toBe(true);
    }
  });
  it("end with a line that says what is made up", () => {
    for (const { description, title, past } of events) {
      const last = description.split("\n\n").at(-1)!;
      expect(last, title).toMatch(/^Demo listing for a course project\. /);
      expect(last, title).toMatch(/\breal\b|took place|played on/);
      expect(last, title).toMatch(/made up/);
      if (past) expect(last, title).toMatch(/reviews here are made up/);
    }
  });
  it("name two sources and where the poster comes from", () => {
    const allowed = [
      "images.fandango.com",
      "www.sonypictures.com",
      "dx35vtwkllhj9.cloudfront.net",
      "api-asset-production.s3.amazonaws.com",
      "tickify.live",
      "static.quicket.me",
    ];
    for (const { poster, sources, title } of events) {
      expect(new Set(sources).size, title).toBeGreaterThanOrEqual(2);
      expect(poster.page, title).toMatch(/^https:\/\//);
      expect(allowed, title).toContain(new URL(poster.image).hostname);
    }
  });
});
