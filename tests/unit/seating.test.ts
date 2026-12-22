import { describe, expect, it } from "vitest";
import { roomOf } from "@/lib/hall/layout";
import { keepSeats, type Inventory } from "@/lib/reservations";
import {
  capacities,
  evenAisles,
  fromTemplate,
  hallLimits,
  layoutBody,
  planOf,
  planProblems,
  seatCount,
  seatsOf,
  section,
  templates,
  trimmed,
  usualAisles,
  type HallPlan,
  type PlannedSection,
} from "@/lib/seating";

const own = { id: "c1", name: "Regular", price: "500" };
const plan = (...sections: PlannedSection[]): HallPlan => ({
  room: null,
  prices: [own],
  sections,
});
/** The template as a host leaves it, with every price filled in. */
const priced = (key: string) => {
  const hall = fromTemplate(key, [own])!;
  return {
    ...hall,
    prices: hall.prices.map((one) => ({ ...one, price: one.price || "300" })),
  };
};

describe("hall templates", () => {
  it.each(templates.map(({ key }) => key))(
    "%s can be saved once its prices are set",
    (key) => {
      expect(planProblems(priced(key))).toEqual([]);
      const blank = planProblems(fromTemplate(key, [own])!);
      expect(blank.every((text) => text.startsWith("Set a price for"))).toBe(
        true,
      );
    },
  );
  it("has a theatre of 400 seats with a balcony", () => {
    const hall = fromTemplate("theatre", [own])!;
    expect(seatCount(hall)).toBe(400);
    expect(capacities(hall)).toEqual([280, 120]);
    expect(hall.sections.at(-1)!.level).toBe("balcony");
  });
  it("does not share its sections with the next hall", () => {
    fromTemplate("club", [own])!.sections[0].blocked.push("A1");
    expect(fromTemplate("club", [own])!.sections[0].blocked).toEqual([]);
  });
  it("knows no other names", () => {
    expect(fromTemplate("arena", [own])).toBeNull();
  });
});

describe("aisles", () => {
  it("adds one aisle to rows of ten or more", () => {
    expect([4, 9, 10, 13].map(usualAisles)).toEqual([[], [], [5], [7]]);
  });
  it("spreads aisles evenly and never at the end of a row", () => {
    expect(evenAisles(20, 2)).toEqual([7, 13]);
    expect(evenAisles(3, 6).every((after) => after > 0 && after < 3)).toBe(
      true,
    );
    expect(evenAisles(1, 1)).toEqual([]);
  });
});

describe("a planned hall", () => {
  it("forgets marks and aisles that a smaller section has no room for", () => {
    const small = trimmed(
      section("Main", 2, 4, {
        aisles: [3, 4, 8],
        accessible: ["A1", "C1", "A5"],
        blocked: ["B4", "B10"],
      }),
    );
    expect(small.aisles).toEqual([3]);
    expect(small.accessible).toEqual(["A1"]);
    expect(small.blocked).toEqual(["B4"]);
  });

  it("shows the seats as a buyer would get them", () => {
    const { seats, sections } = seatsOf(
      plan(
        section("Main", 1, 3, { accessible: ["A1"], blocked: ["A3"] }),
        section("Balcony", 1, 1, { level: "balcony", price: 1 }),
      ),
    );
    expect(sections.map(({ level }) => level)).toEqual(["floor", "balcony"]);
    expect(seats).toHaveLength(4);
    expect(seats[0]).toMatchObject({ label: "A1", accessible: true });
    expect(seats[1]).not.toHaveProperty("accessible");
    expect(seats[2]).toMatchObject({ blocked: true, available: false });
    expect(seats[3]).toMatchObject({ level: "balcony", category_id: "new-1" });
    expect(new Set(seats.map(({ id }) => id)).size).toBe(4);
  });

  it("sends only the prices that a section has, in minor units", () => {
    const body = layoutBody({
      room: "cinema",
      prices: [
        own,
        { id: null, name: "Unused", price: "" },
        { id: null, name: " Balcony ", price: "249.5" },
      ],
      sections: [
        section(" Main ", 2, 3),
        section("Up", 2, 3, { price: 2, level: "balcony" }),
      ],
    });
    expect(body.categories).toEqual([
      { id: "c1", name: "Regular", price_minor: 50000 },
      { id: null, name: "Balcony", price_minor: 24950 },
    ]);
    expect(body.sections.map(({ name, category }) => [name, category])).toEqual(
      [
        ["Main", 0],
        ["Up", 1],
      ],
    );
    expect(body.sections[0]).not.toHaveProperty("price");
  });

  it("reads back what the database saved", () => {
    const saved = planOf({
      event_id: "e",
      version: 3,
      room: null,
      preview: "concert",
      locked: false,
      categories: [
        {
          id: "c1",
          name: "Regular",
          price_minor: 50050,
          kind: "numbered",
          capacity: 24,
        },
        {
          id: "c2",
          name: "Balcony",
          price_minor: 0,
          kind: "numbered",
          capacity: 4,
        },
      ],
      sections: [
        {
          name: "Main",
          category_id: "c1",
          level: "floor",
          beside: false,
          rows: 2,
          columns: 12,
          aisles: null,
          accessible: [],
          blocked: [],
        },
        {
          name: "Up",
          category_id: "c2",
          level: "balcony",
          beside: false,
          rows: 1,
          columns: 4,
          aisles: [],
          accessible: ["A1"],
          blocked: [],
        },
      ],
    })!;
    expect(saved.prices.map(({ price }) => price)).toEqual(["500.5", "0"]);
    // Halls from before sections existed have no aisles of their own.
    expect(saved.sections[0].aisles).toEqual([6]);
    expect(saved.sections[1]).toMatchObject({ price: 1, accessible: ["A1"] });
    expect(planProblems(saved)).toEqual([]);
  });

  it.each<[string, HallPlan, RegExp]>([
    [
      "too many seats",
      plan(section("A", 15, 40), section("B", 1, 1)),
      /601 seats\. The most is 600/,
    ],
    [
      "too wide",
      plan(
        section("Left", 2, 20),
        section("Centre", 2, 20, { beside: true }),
        section("Right", 2, 20, { beside: true }),
      ),
      /^Right does not fit beside the others: 48/,
    ],
    [
      "too deep",
      plan(section("Front", 20, 4), section("Back", 11, 4)),
      /^Back does not fit behind the others: 30 rows is the most on the floor/,
    ],
    [
      "a deep balcony",
      plan(section("Main", 4, 4), section("Up", 13, 4, { level: "balcony" })),
      /^Up does not fit behind the others: 12 rows is the most on the balcony/,
    ],
    [
      "only a balcony",
      plan(section("Up", 4, 4, { level: "balcony" })),
      /needs a section on the floor/,
    ],
    ["no section name", plan(section(" ", 2, 2)), /every section a name/],
    [
      "one name twice",
      plan(section("Main", 2, 2), section("main ", 2, 2)),
      /its own name/,
    ],
    [
      "a price without an amount",
      { ...plan(section("A", 2, 2)), prices: [{ ...own, price: "" }] },
      /^Set a price for Regular/,
    ],
    [
      "a price that is not a number",
      { ...plan(section("A", 2, 2)), prices: [{ ...own, price: "-5" }] },
      /^Set a price for Regular/,
    ],
    [
      "nothing left to sell",
      plan(section("A", 1, 2, { blocked: ["A1", "A2"] })),
      /^Every seat at Regular is blocked/,
    ],
  ])("says what is wrong with %s", (_, hall, text) => {
    const problems = planProblems(hall);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(text);
  });

  it("allows the largest hall", () => {
    expect(hallLimits.seats).toBe(600);
    expect(planProblems(plan(section("A", 15, 40)))).toEqual([]);
  });
  it("counts sections beside each other once towards the depth", () => {
    expect(
      planProblems(
        plan(
          section("Left", 20, 6),
          section("Right", 20, 6, { beside: true }),
          section("Back", 10, 12),
        ),
      ),
    ).toEqual([]);
  });
});

describe("the room of an availability answer", () => {
  it("follows the category for halls from before rooms could be chosen", () => {
    expect(roomOf("concert-hall-v1", "movie")).toBe("cinema");
    expect(roomOf("concert-hall-v1", "other")).toBe("auditorium");
  });
  it("is what the host chose, and nothing for unknown rooms", () => {
    expect(roomOf("sports", "movie")).toBe("sports");
    expect(roomOf("stadium-v9", "sports")).toBeNull();
    expect(roomOf(null, "sports")).toBeNull();
  });
});

describe("seats between two answers", () => {
  const answer = (taken: string[] = []): Inventory => {
    const { seats, sections } = seatsOf(plan(section("Main", 2, 3)));
    return {
      session_id: "s1",
      server_now: "2026-12-23T00:00:00Z",
      eligible: true,
      canceled: false,
      preview: "concert",
      sections,
      categories: [],
      seats: seats.map((seat) =>
        taken.includes(seat.label) ? { ...seat, available: false } : seat,
      ),
    };
  };
  it("stay the same objects when nothing changed", () => {
    const first = answer();
    const next = keepSeats(first, answer());
    expect(next.seats).toBe(first.seats);
    expect(next.sections).toBe(first.sections);
  });
  it("change only where something changed", () => {
    const first = answer();
    const { seats } = keepSeats(first, answer(["A2"]));
    expect(seats[1].available).toBe(false);
    expect(seats.filter((seat, i) => seat === first.seats[i])).toHaveLength(5);
  });
  it("are new for another session", () => {
    const other = { ...answer(), session_id: "s2" };
    expect(keepSeats(answer(), other)).toBe(other);
  });
});
