import { describe, expect, it } from "vitest";
import { submissionSchema } from "@/lib/event-schemas";
import { demoEvents, hosts } from "../../scripts/demo-events.mjs";

// Late evening in Dhaka, when the UTC date is still the day before.
const now = Date.parse("2026-12-22T23:30:00+06:00");
const events = demoEvents(now);
const dhaka = (time: string) =>
  new Date(Date.parse(time) + 6 * 3_600_000).toISOString().slice(0, 16);

describe("demo events", () => {
  it("cover every category and have names of their own", () => {
    expect(new Set(events.map((event) => event.category))).toEqual(
      new Set(["movie", "concert", "comedy", "sports", "other"]),
    );
    for (const field of ["key", "title"] as const)
      expect(new Set(events.map((event) => event[field])).size).toBe(
        events.length,
      );
    for (const event of events) expect(hosts).toHaveProperty(event.host);
  });
  it("pass the same checks as a real host's submission", () => {
    for (const event of events)
      for (const session of event.sessions)
        for (const [name, price, capacity] of event.tickets) {
          const result = submissionSchema.safeParse({
            title: event.title,
            description: event.description,
            category: event.category,
            venue_name: event.venue[0],
            address: event.venue[1],
            city: event.venue[2],
            starts_at: dhaka(session.starts_at),
            ends_at: dhaka(session.ends_at),
            ticket_name: name,
            price,
            capacity,
          });
          expect(result.error?.issues, event.title).toBeUndefined();
        }
  });
  it("have seat maps the database accepts", () => {
    for (const { seats, tickets, title } of events)
      if (seats) {
        expect(seats[0], title).toBeLessThanOrEqual(8);
        expect(seats[1], title).toBeLessThanOrEqual(12);
        expect(tickets[0][2], title).toBe(seats[0] * seats[1]);
      }
  });
  it("start tomorrow or later, in order, and no film plays before its release", () => {
    for (const { sessions, title } of events) {
      const starts = sessions.map((session) => dhaka(session.starts_at));
      expect(starts, title).toEqual([...new Set(starts)].sort());
      expect(starts[0].slice(0, 10) > "2026-12-22", title).toBe(true);
    }
    const first = (title: string) =>
      dhaka(
        events.find((event) => event.title === title)!.sessions[0].starts_at,
      );
    expect(first("Jumanji: Open World").slice(0, 10)).toBe("2026-12-25");
    expect(first("Avengers: Doomsday")).toBe("2026-12-23T11:00");
  });
  it("leave it to the site to say that it runs in test mode", () => {
    for (const { description, title } of events)
      expect(description, title).not.toMatch(/course project|\bdemo\b|নমুনা/i);
  });
  it("mix categories on the first page of the catalogue", () => {
    const page = events
      .toSorted((a, b) =>
        a.sessions[0].starts_at.localeCompare(b.sessions[0].starts_at),
      )
      .slice(0, 12);
    expect(new Set(page.map((event) => event.category)).size).toBe(5);
  });
});
