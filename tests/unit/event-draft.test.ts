import { describe, expect, it } from "vitest";
import {
  draftSeats,
  draftSections,
  draftValues,
  layoutOf,
  missingFields,
  nextStep,
  previewEvent,
} from "@/lib/event-draft";
import { submissionSchema } from "@/lib/event-schemas";
import { type EventDetail } from "@/lib/events";
import { seatingSchema } from "@/lib/reservations";

const now = Date.parse("2026-12-01T06:00:00Z");
const event: EventDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  host_id: "22222222-2222-4222-8222-222222222222",
  slug: "event-1",
  title: "Dhaka Unplugged",
  description: "Acoustic music.",
  category: "concert",
  organizer_name: "Host",
  status: "draft",
  version: 3,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  venue: { name: "Hall", address: "1 Road", city: "Dhaka" },
  sessions: [
    {
      id: "s1",
      starts_at: "2026-12-20T12:00:00Z",
      ends_at: "2026-12-20T15:00:00Z",
    },
    {
      id: "s2",
      starts_at: "2026-12-10T12:00:00Z",
      ends_at: "2026-12-10T15:00:00Z",
    },
  ],
  tickets: [
    { id: "t1", name: "Seat", price_minor: 50_050, capacity: 24 },
    { id: "t2", name: "Floor", price_minor: 30_000, capacity: 100 },
  ],
  poster: null,
  next_session: "2026-12-10T12:00:00Z",
  starting_price: 30_000,
};

describe("submit checklist", () => {
  it("asks for exactly what the server asks for", () => {
    const listed = draftSections.flatMap(({ fields }) => Object.keys(fields));
    const refused = submissionSchema.safeParse(draftValues());
    expect(refused.success).toBe(false);
    const asked = new Set(refused.error!.issues.map(({ path }) => path[0]));
    expect([...asked].sort()).toEqual([...listed].sort());
  });
  it("names what is empty, by section", () => {
    const values = { ...draftValues(event), city: " ", price: "" };
    expect(missingFields(values)).toEqual([
      { title: "Basics", missing: [] },
      { title: "When and where", missing: [{ name: "city", label: "City" }] },
      { title: "Tickets", missing: [{ name: "price", label: "Price" }] },
    ]);
    expect(
      missingFields(draftValues(event)).flatMap(({ missing }) => missing),
    ).toEqual([]);
  });
  it("does not count a free ticket as a missing price", () => {
    const free = {
      ...event,
      tickets: [{ ...event.tickets[0], price_minor: 0 }],
    };
    expect(
      missingFields(draftValues(free)).flatMap(({ missing }) => missing),
    ).toEqual([]);
  });
});

describe("card preview", () => {
  it("shows what is typed and keeps the other sessions and tickets", () => {
    const shown = previewEvent(
      event,
      {
        ...draftValues(event),
        title: "New name",
        starts_at: "2026-12-05T18:00",
        ends_at: "2026-12-05T21:00",
        price: "99.5",
      },
      now,
    );
    expect(shown).toMatchObject({
      title: "New name",
      version: 3,
      next_session: "2026-12-05T12:00:00.000Z",
      starting_price: 9950,
    });
    expect(shown.sessions).toHaveLength(2);
    expect(shown.tickets[1]).toEqual(event.tickets[1]);
  });
  it("works for an event that does not exist yet", () => {
    expect(previewEvent(undefined, draftValues(), now)).toMatchObject({
      title: "",
      category: "other",
      next_session: null,
      starting_price: null,
    });
  });
});

describe("draft seats", () => {
  it("names seats as the database does and stays inside its limits", () => {
    const seats = draftSeats(8, 12, "t1");
    expect(seats).toHaveLength(96);
    expect([seats[0].label, seats.at(-1)!.label]).toEqual(["A1", "H12"]);
    expect(new Set(seats.map(({ id }) => id)).size).toBe(96);
    expect(layoutOf(seats)).toEqual({ rows: 8, columns: 12 });
    expect(layoutOf([])).toBeNull();
    const ask = (rows: number, columns: number) =>
      seatingSchema.safeParse({
        version: 1,
        category_id: event.id,
        rows,
        columns,
      }).success;
    expect([ask(8, 12), ask(9, 12), ask(8, 13)]).toEqual([true, false, false]);
  });
});

describe("next step", () => {
  const step = (change: Partial<EventDetail>) =>
    nextStep({ ...event, ...change }, now).label;
  it("follows the status", () => {
    expect(step({})).toBe("Review and submit");
    expect(step({ title: "" })).toBe("Continue the draft");
    expect(step({ status: "changes_requested" })).toBe("Make the changes");
    expect(step({ status: "pending_review" })).toBe("View submission");
    expect(step({ status: "published" })).toBe("Manage event");
  });
  it("leads to the door on the day", () => {
    expect(
      step({ status: "published", next_session: "2026-12-01T13:00:00Z" }),
    ).toBe("Check in tickets");
    expect(step({ status: "published", next_session: null })).toBe(
      "Manage event",
    );
  });
});
