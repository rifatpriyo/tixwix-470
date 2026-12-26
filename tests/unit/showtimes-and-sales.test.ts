import { describe, expect, it } from "vitest";
import { calendarFile } from "@/lib/calendar";
import { fieldErrors, forPeople } from "@/lib/errors";
import {
  draftValues,
  missingFields,
  previewEvent,
  sameFields,
  sentValues,
  typedValues,
} from "@/lib/event-draft";
import { draftSchema, submissionSchema } from "@/lib/event-schemas";
import {
  eventInput,
  fromPrice,
  knowsLists,
  saleNote,
  saleState,
  type EventDetail,
} from "@/lib/events";
import { EventRepository } from "@/repositories/events";
import { ReservationRepository } from "@/repositories/reservations";
import { demoEvents } from "../../scripts/demo-events.mjs";

const now = Date.parse("2026-12-01T06:00:00Z");
const id = (n: number) =>
  `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const event: EventDetail = {
  id: id(1),
  host_id: id(2),
  slug: "event-1",
  title: "Dhaka Unplugged",
  description: "Acoustic music.",
  category: "concert",
  organizer_name: "Host",
  status: "draft",
  version: 3,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  customer_limit: 4,
  venue: {
    name: "Star House",
    address: "1 Road",
    city: "Dhaka",
    hall: "Hall 2",
  },
  sessions: [
    {
      id: id(11),
      starts_at: "2026-12-20T12:00:00Z",
      ends_at: "2026-12-20T15:00:00Z",
    },
    {
      id: id(12),
      starts_at: "2026-12-10T12:00:00Z",
      ends_at: "2026-12-10T15:00:00Z",
    },
  ],
  tickets: [
    {
      id: id(21),
      name: "Early bird",
      price_minor: 30_000,
      capacity: 40,
      kind: "general_admission",
      sale_ends_at: "2026-11-30T18:00:00Z",
    },
    {
      id: id(22),
      name: "Floor",
      price_minor: 50_050,
      capacity: 100,
      kind: "general_admission",
    },
    {
      id: id(23),
      name: "Balcony",
      price_minor: 70_000,
      capacity: 24,
      kind: "numbered",
      sale_starts_at: "2026-12-05T04:00:00Z",
    },
  ],
  poster: null,
  next_session: "2026-12-10T12:00:00Z",
  starting_price: 50_050,
};
const old: EventDetail = { ...event, customer_limit: undefined };

describe("the sale of a ticket type", () => {
  it("has a start that belongs to it and an end that does not", () => {
    const sale = {
      sale_starts_at: "2026-12-01T06:00:00Z",
      sale_ends_at: "2026-12-02T06:00:00Z",
    };
    const at = (time: string) => saleState(sale, Date.parse(time));
    expect(at("2026-12-01T05:59:59Z")).toBe("soon");
    expect(at("2026-12-01T06:00:00Z")).toBe("open");
    expect(at("2026-12-02T05:59:59Z")).toBe("open");
    expect(at("2026-12-02T06:00:00Z")).toBe("ended");
    expect(saleState({}, now)).toBe("open");
  });
  it("is told in Dhaka time", () => {
    const notes = event.tickets.map((ticket) => saleNote(ticket, now));
    expect(notes[0]).toBe("Sale ended");
    expect(notes[1]).toBeNull();
    expect(notes[2]).toMatch(/^On sale from Sat 5 Dec.*, 10:00$/);
    expect(saleNote({ sale_ends_at: "2026-12-01T18:30:00Z" }, now)).toMatch(
      /^Until Wed 2 Dec.*, 00:30$/,
    );
  });
  it("decides the price on a card", () => {
    expect(fromPrice(event, now)).toBe("From BDT 500.5");
    const [early, floor] = event.tickets;
    const only = (
      tickets: EventDetail["tickets"],
      starting_price: number | null,
    ) => fromPrice({ tickets, starting_price }, now);
    expect(only([early], null)).toBe("Sale ended");
    expect(only([early, { ...floor, price_minor: 0 }], 0)).toBe("Free");
    expect(only([], null)).toBe("Price not set");
  });
});

describe("the editor's lists", () => {
  it("are there only where the database keeps them", () => {
    expect([knowsLists(event), knowsLists(old)]).toEqual([true, false]);
    expect(knowsLists({ ...event, customer_limit: null })).toBe(true);
    for (const name of ["sessions", "tickets", "hall", "customer_limit"]) {
      expect(eventInput(event)).toHaveProperty(name);
      expect(eventInput(old)).not.toHaveProperty(name);
      expect(draftValues(old)).not.toHaveProperty(name);
      expect(draftValues()).not.toHaveProperty(name);
      expect(draftValues(undefined, "public", true)).toHaveProperty(name);
    }
  });
  it("pass as they were loaded, by time, and keep the first row in the old fields", () => {
    const input = draftSchema.parse(sentValues(draftValues(event), event));
    expect(input).toEqual({
      ...eventInput(event),
      starts_at: "2026-12-10T18:00",
      ends_at: "2026-12-10T21:00",
    });
    expect(input.sessions!.map((row) => row.id)).toEqual([id(12), id(11)]);
    expect(input.tickets![2]).toEqual({
      id: id(23),
      name: "Balcony",
      price: 700,
      capacity: 24,
      sale_starts_at: "2026-12-05T10:00",
      sale_ends_at: "",
    });
    expect(input.customer_limit).toBe(4);
    expect(submissionSchema.safeParse(input).success).toBe(true);
  });
  it("read a form by row", () => {
    const values = typedValues(draftValues(event), [
      ["title", "New"],
      ["sessions.1.ends_at", "2026-12-20T22:00"],
      ["tickets.0.price", "250"],
      ["tickets.9.price", "1"],
    ]);
    expect(values.title).toBe("New");
    expect(values.sessions![1].ends_at).toBe("2026-12-20T22:00");
    expect(values.tickets!.map((row) => row.price)).toEqual([
      "250",
      "500.5",
      "700",
    ]);
  });
  it("name what is missing and what is wrong, by row", () => {
    const values = draftValues(undefined, undefined, true);
    expect(missingFields(values).flatMap((s) => s.missing)).toHaveLength(11);
    values.sessions!.push({
      ...values.sessions![0],
      key: "b",
      starts_at: "2026-12-20T22:00",
      ends_at: "2026-12-20T21:00",
    });
    values.tickets!.push({
      ...values.tickets![0],
      key: "b",
      name: "B",
      sale_starts_at: "2026-12-20T22:00",
      sale_ends_at: "2026-12-20T22:00",
    });
    const missing = missingFields(values).flatMap((s) => s.missing);
    expect(missing).toContainEqual({
      name: "sessions.0.starts_at",
      label: "Start of showtime 1",
    });
    expect(missing).toContainEqual({
      name: "tickets.1.price",
      label: "Price of ticket type 2",
    });
    const draft = draftSchema.safeParse(sentValues(values));
    expect(Object.keys(fieldErrors(draft.error!.issues)).sort()).toEqual([
      "sessions",
      "sessions.1.ends_at",
      "tickets",
      "tickets.1.sale_ends_at",
    ]);
    // The list to work through is what the server would ask for.
    values.sessions![1].ends_at = values.tickets![1].sale_ends_at = "";
    const asked = fieldErrors(
      submissionSchema.safeParse(sentValues(values)).error!.issues,
    );
    expect(
      Object.keys(asked)
        .filter((name) => name !== "sessions" && name !== "tickets")
        .sort(),
    ).toEqual(
      missingFields(values)
        .flatMap((s) => s.missing.map(({ name }) => name))
        .sort(),
    );
  });
  it("take a limit from 1 to 20", () => {
    const limit = (customer_limit: unknown) =>
      draftSchema.safeParse({ ...eventInput(event), customer_limit });
    for (const bad of ["0", "21", "1.5", "x"])
      expect(limit(bad).success, bad).toBe(false);
    expect(limit("").data?.customer_limit).toBeNull();
    expect(limit("20").data?.customer_limit).toBe(20);
    expect(limit(undefined).data).not.toHaveProperty("customer_limit", null);
  });
  it("leave numbered prices to the seating editor", () => {
    // It saved a new price and a new name while this form was open.
    const values = draftValues(event);
    const next: EventDetail = {
      ...event,
      tickets: [
        ...event.tickets.slice(0, 2),
        {
          ...event.tickets[2],
          name: "Gallery",
          price_minor: 80_000,
          capacity: 30,
        },
        {
          id: id(24),
          name: "Box",
          price_minor: 90_000,
          capacity: 4,
          kind: "numbered",
        },
      ],
    };
    values.tickets![2].sale_ends_at = "2026-12-09T12:00";
    const sent = sentValues(values, next).tickets!;
    expect(sent.map(({ name, price }) => [name, price])).toEqual([
      ["Early bird", "300"],
      ["Floor", "500.5"],
      ["Gallery", "800"],
      ["Box", "900"],
    ]);
    expect(sent[2].sale_ends_at).toBe("2026-12-09T12:00");
  });
  it("know their own rows after they are saved", () => {
    const shown = draftValues(event);
    shown.sessions![1] = { ...shown.sessions![1], id: "", key: "new" };
    expect(sameFields(draftValues(event), shown)?.sessions![1]).toMatchObject({
      id: id(11),
      key: "new",
    });
    shown.sessions![1].ends_at = "";
    expect(sameFields(draftValues(event), shown)).toBeNull();
  });
  it("show on the card", () => {
    const values = draftValues(event);
    values.sessions!.pop();
    values.tickets![1].price = "99.5";
    values.hall = "Hall 3";
    const shown = previewEvent(event, values, now);
    expect(shown.sessions).toHaveLength(1);
    expect(shown.starting_price).toBe(9950);
    expect(shown.venue?.hall).toBe("Hall 3");
  });
});

describe("what the database says", () => {
  const answering = (error: object) =>
    ({ rpc: async () => ({ data: null, error }) }) as never;
  const events = (error: object) =>
    new EventRepository(answering(error)).transition("a", 1, "submit", null);
  const booking = (error: object) =>
    new ReservationRepository(answering(error)).create({
      session_id: "a",
      idempotency_key: "b",
      seat_ids: [],
      general_admission: [],
    });
  it("is passed on when it is meant for people", async () => {
    const hall =
      "Hall conflict (Dhaka time). Overlapping another event in the same hall: 20 Dec 2099, 14:00.";
    await expect(
      events({ code: "PT409", message: hall }),
    ).rejects.toMatchObject({ status: 409, message: hall });
    await expect(
      events({ code: "22023", message: "An event has 1 to 20 showtimes." }),
    ).rejects.toMatchObject({
      status: 422,
      message: "An event has 1 to 20 showtimes.",
    });
    for (const message of [
      "Not on sale yet: Late entry. Sales start on 24 Dec 2099, 19:00 (Dhaka time).",
      "The sale has ended: Early bird. Choose another ticket type.",
      "This is over the limit. One customer can have up to 4 tickets for this event, and you have 2 already.",
    ])
      await expect(booking({ code: "PT409", message })).rejects.toMatchObject({
        status: 409,
        message,
      });
  });
  it("stays general when it is not", async () => {
    await expect(
      events({ code: "PT409", message: "Stale or locked event" }),
    ).rejects.toMatchObject({
      message: expect.stringContaining("This event has changed"),
    });
    await expect(
      booking({ code: "PT409", message: "Not enough tickets remain" }),
    ).rejects.toMatchObject({
      message: expect.stringContaining("Inventory changed"),
    });
    expect(forPeople(undefined)).toBe(false);
  });
});

it("a calendar entry says which hall", () => {
  const [session] = event.sessions;
  expect(
    calendarFile(
      event,
      session as Parameters<typeof calendarFile>[1],
      "https://example.test",
    ),
  ).toContain("LOCATION:Star House\\, Hall 2\\, 1 Road\\, Dhaka");
});

it("no two demo events use one hall at the same time", () => {
  for (const days of [0, 9, 40]) {
    const all = demoEvents(now + days * 86_400_000).flatMap((event) =>
      event.sessions.map((session) => ({
        ...session,
        title: event.title,
        hall: event.venue.join().toLowerCase(),
      })),
    );
    for (const [index, a] of all.entries())
      for (const b of all.slice(index + 1))
        if (a.hall === b.hall)
          expect(
            a.ends_at <= b.starts_at || b.ends_at <= a.starts_at,
            `${a.title} and ${b.title}`,
          ).toBe(true);
  }
});
