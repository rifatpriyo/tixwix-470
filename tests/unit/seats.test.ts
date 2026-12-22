import { describe, expect, it } from "vitest";
import { bestSeats, listed, nearestFree } from "@/lib/best-seats";
import { clock, holdNotice } from "@/lib/hold";
import { seatAfterKey, seatName, seatPlan } from "@/lib/seat-map";
import { section, seatsOf } from "@/lib/seating";
import type { Inventory, Seat } from "@/lib/reservations";

/** Draws a hall from text: "." is free, "x" is taken, "b" is free and in the
    cheaper category "back". */
function hall(...rows: string[]): Seat[] {
  return rows.flatMap((row, r) =>
    [...row].map((mark, c) => {
      const letter = String.fromCharCode(65 + r);
      return {
        id: `${letter}${c + 1}`,
        category_id: mark === "b" ? "back" : "front",
        section: "Main",
        row_label: letter,
        row_index: r,
        seat_number: c + 1,
        columns: row.length,
        label: `${letter}${c + 1}`,
        available: mark !== "x",
      };
    }),
  );
}
const categories: Inventory["categories"] = [
  {
    id: "front",
    name: "Front",
    price_minor: 100000,
    kind: "numbered",
    remaining: null,
  },
  {
    id: "back",
    name: "Back",
    price_minor: 60000,
    kind: "numbered",
    remaining: null,
  },
];
const best = (seats: Seat[], wish: Parameters<typeof bestSeats>[2]) => {
  const result = bestSeats(seats, categories, wish);
  return result.seats
    ? result.seats.map(({ label }) => label).join(" ")
    : result;
};

describe("best seats together", () => {
  it("takes the middle of the middle row", () => {
    const empty = hall(".....", ".....", ".....", ".....", ".....");
    expect(best(empty, { count: 1 })).toBe("C3");
    expect(best(empty, { count: 3 })).toBe("C2 C3 C4");
  });
  it("prefers the front row and the lower number when two groups are equal", () => {
    expect(best(hall("....", "....", "....", "...."), { count: 2 })).toBe(
      "B2 B3",
    );
    expect(best(hall("....."), { count: 2 })).toBe("A2 A3");
  });
  it("weighs the centre against the middle rows", () => {
    // The middle row is free only at its far end.
    expect(
      best(hall(".......", ".......", "xxxxx..", ".......", "......."), {
        count: 2,
      }),
    ).toBe("B3 B4");
  });
  it("never joins seats across a taken seat, a row or a section", () => {
    const seats = hall(".x.", "x.x");
    expect(best(seats, { count: 2 })).toMatchObject({ seats: null, fits: 1 });
    const other = hall("..").map((seat) => ({
      ...seat,
      id: `Balcony ${seat.id}`,
      section: seat.seat_number === 1 ? "Balcony" : "Main",
    }));
    expect(best(other, { count: 2 })).toMatchObject({ seats: null, fits: 1 });
  });
  it("keeps a group on one side of the aisle when it can", () => {
    expect(best(hall("............"), { count: 2 })).toBe("A5 A6");
    expect(best(hall("xxxxx..xxxxx"), { count: 2 })).toBe("A6 A7");
  });
  it("stays in the chosen category", () => {
    const seats = hall("...", "...", "bbb", "bbb");
    expect(best(seats, { count: 2, category: "back" })).toBe("C1 C2");
    expect(best(seats, { count: 2, category: "front" })).toBe("B1 B2");
  });
  it("counts the budget for the whole group", () => {
    const seats = hall("...", "...", "...", "bbb", "bbb");
    expect(best(seats, { count: 2 })).toBe("C1 C2");
    expect(best(seats, { count: 2, budget: 200000 })).toBe("C1 C2");
    expect(best(seats, { count: 2, budget: 199999 })).toBe("D1 D2");
    expect(best(seats, { count: 3, budget: 150000 })).toEqual({
      seats: null,
      reason: "3 seats together cost at least BDT 1,800.",
      fits: 2,
    });
    expect(best(seats, { count: 1, budget: 100 })).toEqual({
      seats: null,
      reason: "The cheapest free seat costs BDT 600.",
      fits: 0,
    });
  });
  it("adds up the price of a mixed group", () => {
    expect(
      bestSeats(hall("x.bx"), categories, { count: 2, budget: 160000 }),
    ).toMatchObject({ total: 160000 });
  });
  it("explains why nothing fits and says what would", () => {
    expect(best(hall("xx", "xx"), { count: 2 })).toEqual({
      seats: null,
      reason: "No seats are free.",
      fits: 0,
    });
    expect(best(hall("..", "bx"), { count: 2, category: "back" })).toEqual({
      seats: null,
      reason: "Only 1 seat is free in Back.",
      fits: 1,
    });
    expect(best(hall("...x", "..x."), { count: 4 })).toEqual({
      seats: null,
      reason:
        "No 4 free seats are next to each other. The longest row of free seats has 3.",
      fits: 3,
    });
  });
  it("does not change the list it is given", () => {
    const seats = hall("...", "...").reverse();
    const before = seats.map(({ id }) => id);
    bestSeats(seats, categories, { count: 2 });
    expect(seats.map(({ id }) => id)).toEqual(before);
  });
});

describe("a seat in place of one that was taken", () => {
  const names = (lost: string[], seats: Seat[], keep: string[] = []) =>
    nearestFree(
      seats.filter(({ id }) => lost.includes(id)),
      seats,
      keep,
    ).map(({ id }) => id);
  it("is the nearest free one", () => {
    expect(names(["B2"], hall("...", ".x.", "..."))).toEqual(["B1"]);
    // The next row is nearer than three seats along.
    expect(names(["B3"], hall(".....", "xxxx.x", "....."))).toEqual(["A3"]);
  });
  it("is beside the friends when both sides are as near", () => {
    const seats = hall("..x..");
    expect(names(["A3"], seats, ["A5"])).toEqual(["A4"]);
    expect(names(["A3"], seats, ["A1"])).toEqual(["A2"]);
  });
  it("costs the same when that is possible", () => {
    expect(names(["A1"], hall("xb."))).toEqual(["A3"]);
    expect(names(["A1"], hall("xb"))).toEqual(["A2"]);
  });
  it("is different for each lost seat, and never one already chosen", () => {
    expect(names(["A2", "A3"], hall(".xx."), ["A1"])).toEqual(["A4"]);
    expect(names(["A2", "A3"], hall(".xx."))).toEqual(["A1", "A4"]);
    expect(names(["A1"], hall("xx"))).toEqual([]);
  });
  it("is named in a sentence", () => {
    expect(listed(["A1"])).toBe("A1");
    expect(listed(["A1", "A2"])).toBe("A1 and A2");
    expect(listed(["A1", "A2", "A3"])).toBe("A1, A2 and A3");
  });
});

describe("the flat seat map", () => {
  // The rows of one section are equally long, so the short one is a section of
  // its own that stands behind.
  const plan = seatPlan(
    hall("............", "............", "......").map((seat) =>
      seat.row_index === 2 ? { ...seat, section: "Rear", row_index: 0 } : seat,
    ),
  );
  it("curves towards the front and leaves an aisle", () => {
    const [front, , short] = plan.rows;
    const x = front.seats.map((s) => s.x);
    expect(x[6] - x[5]).toBeCloseTo(1.7);
    expect(x[1] - x[0]).toBeCloseTo(1);
    expect(x[0]).toBeCloseTo(-x[11]);
    expect(front.seats[0].rise).toBeGreaterThan(front.seats[5].rise);
    expect(plan.bands[0].rise).toBe(front.seats[0].rise);
    expect(plan.width).toBeCloseTo(12.7);
    expect(short.seats[3].x - short.seats[2].x).toBeCloseTo(1);
  });
  it.each([
    ["A1", "ArrowRight", "A2"],
    ["A6", "ArrowRight", "A7"],
    ["A1", "ArrowLeft", "A1"],
    ["A12", "ArrowRight", "A12"],
    ["A3", "ArrowDown", "B3"],
    ["B3", "ArrowUp", "A3"],
    ["A3", "ArrowUp", "A3"],
    // A shorter row: the seat straight behind, not the one with that number.
    ["B7", "ArrowDown", "C4"],
    ["B12", "ArrowDown", "C6"],
    ["C1", "ArrowDown", "C1"],
    ["B5", "Home", "B1"],
    ["B5", "End", "B12"],
  ])("from %s, %s goes to %s", (from, key, to) => {
    expect(seatAfterKey(plan, from, key)).toBe(to);
  });
  it("goes to the ends of the hall, and leaves other keys alone", () => {
    expect(seatAfterKey(plan, "B5", "Home", true)).toBe("A1");
    expect(seatAfterKey(plan, "B5", "End", true)).toBe("C6");
    expect(seatAfterKey(plan, "B5", "Enter")).toBeNull();
    expect(seatAfterKey(plan, "Z9", "Home")).toBeNull();
  });
});

/** Two blocks side by side, one behind them and a balcony, for one price. */
const large = (change: (seat: Seat) => Partial<Seat> = () => ({})) => {
  const { seats, sections } = seatsOf({
    prices: [{ id: "front", name: "Front", price: "1000" }],
    sections: [
      section("Left", 4, 6, { aisles: [] }),
      section("Right", 3, 6, { aisles: [], beside: true }),
      section("Rear", 2, 12),
      section("Balcony", 2, 12, { level: "balcony" }),
    ],
  });
  return {
    sections,
    seats: seats.map((seat) => ({ ...seat, ...change(seat) })),
  };
};
const at = (seats: Seat[], section: string, label: string) =>
  seats.find((s) => s.section === section && s.label === label)!;

describe("a hall with sections", () => {
  const found = (
    { seats, sections }: ReturnType<typeof large>,
    wish: Parameters<typeof bestSeats>[2],
  ) => {
    const result = bestSeats(seats, categories, wish, sections);
    return result.seats
      ? result.seats.map((seat) => seatName(seat, sections)).join(", ")
      : result;
  };
  it("names a section only where there are more", () => {
    const { seats, sections } = large();
    expect(seatName(seats[0], sections)).toBe("Left A1");
    expect(seatName(seats[0], sections.slice(0, 1))).toBe("A1");
    expect(seatName(seats[0])).toBe("A1");
  });
  it("looks for the middle of the hall, not of each section", () => {
    // Rows: 4 beside each other, one to walk along, 2 more. The middle is D.
    expect(found(large(), { count: 2 })).toBe("Left D5, Left D6");
    expect(found(large(), { count: 8 })).toBe(
      "Rear A3, Rear A4, Rear A5, Rear A6, Rear A7, Rear A8, Rear A9, Rear A10",
    );
  });
  it("does not seat a group on both sides of the gap between sections", () => {
    const few = large(({ section, seat_number, row_index }) => ({
      available:
        row_index === 0 &&
        ((section === "Left" && seat_number > 4) ||
          (section === "Right" && seat_number < 3)),
    }));
    expect(found(few, { count: 4 })).toMatchObject({ seats: null, fits: 2 });
    expect(found(few, { count: 2 })).toBe("Left A5, Left A6");
  });
  it("offers the balcony when the floor has nothing as good", () => {
    const floor = large(({ level, seat_number }) => ({
      available: level === "balcony" || seat_number === 1,
    }));
    expect(found(floor, { count: 2 })).toBe("Balcony A5, Balcony A6");
  });
  it("leaves accessible seats for people who need them", () => {
    const marked = large(({ section, label }) => ({
      accessible: section === "Left" && ["D5", "D6", "A1"].includes(label),
    }));
    expect(found(marked, { count: 2 })).not.toMatch(/Left D/);
    expect(found(marked, { count: 2, accessible: true })).toBe(
      "Left D5, Left D6",
    );
    const only = large(({ section, label }) => ({
      accessible: true,
      available: section === "Left" && ["A1", "A2"].includes(label),
    }));
    expect(found(only, { count: 2 })).toBe("Left A1, Left A2");
    expect(found(large(), { count: 2, accessible: true })).toMatchObject({
      reason: "No accessible seats are free.",
      fits: 0,
    });
    const alone = large(({ section, label }) => ({
      accessible: label === "A1",
      available:
        label === "A1" ? section === "Left" : label !== "A2" && label !== "B1",
    }));
    expect(found(alone, { count: 2, accessible: true })).toMatchObject({
      reason:
        "No 2 free seats are next to each other with an accessible one among them.",
      fits: 1,
    });
  });
  it("never offers a blocked seat", () => {
    const { seats, sections } = seatsOf({
      prices: [{ id: "front", name: "Front", price: "1000" }],
      sections: [section("Main", 1, 5, { blocked: ["A3"] })],
    });
    expect(bestSeats(seats, categories, { count: 3 }, sections)).toMatchObject({
      seats: null,
      fits: 2,
    });
  });
  it("finds a replacement in the same section, then on the same storey", () => {
    const instead = (free: [string, string][]) => {
      const { seats, sections } = large(({ section, label }) => ({
        available: free.some(([s, l]) => s === section && l === label),
      }));
      const lost = at(seats, "Left", "C6");
      return nearestFree([lost], seats, [], sections).map((seat) =>
        seatName(seat, sections),
      );
    };
    // The seat across the gap is nearer, but it is somewhere else.
    expect(
      instead([
        ["Right", "C1"],
        ["Left", "A1"],
      ]),
    ).toEqual(["Left A1"]);
    expect(
      instead([
        ["Balcony", "A6"],
        ["Rear", "B12"],
      ]),
    ).toEqual(["Rear B12"]);
    expect(instead([["Balcony", "A6"]])).toEqual(["Balcony A6"]);
  });
  it("replaces an ordinary seat by an ordinary one, and the other way round", () => {
    const { seats, sections } = large(({ section, label }) => ({
      available: section === "Left" && ["B2", "D6"].includes(label),
      accessible: ["B2", "C6"].includes(label),
    }));
    const swap = (label: string) =>
      nearestFree([at(seats, "Left", label)], seats, [], sections)[0].label;
    expect(swap("B1")).toBe("D6");
    expect(swap("C6")).toBe("B2");
  });

  const { seats, sections } = large();
  const plan = seatPlan(seats, sections);
  it("puts sections beside each other in one row of the map", () => {
    expect(plan.bands.map(({ rows }) => rows.length)).toEqual([4, 2, 2]);
    expect(plan.bands[0].sections.map(({ name }) => name)).toEqual([
      "Left",
      "Right",
    ]);
    const [left, right] = plan.bands[0].sections;
    expect(left.x).toBeCloseTo(-right.x);
    expect(plan.rows[0].seats.map(({ seat }) => seat.section)).toEqual([
      ...Array(6).fill("Left"),
      ...Array(6).fill("Right"),
    ]);
    // Row D is on the left only.
    expect(plan.rows[3].seats).toHaveLength(6);
    expect(plan.width).toBeCloseTo(12.7);
  });
  it.each([
    ["Left A6", "ArrowRight", "Right A1"],
    ["Left C6", "ArrowDown", "Left D6"],
    ["Right C6", "ArrowDown", "Left D6"],
    ["Left D1", "ArrowDown", "Rear A1"],
    ["Rear B12", "ArrowDown", "Balcony A12"],
    ["Right B3", "PageDown", "Rear A9"],
    ["Rear B9", "PageUp", "Right A3"],
    ["Balcony A4", "PageDown", "Balcony B4"],
    ["Left C2", "PageUp", "Left A2"],
  ])("from %s, %s goes to %s", (from, key, to) => {
    const [section, label] = from.split(" ");
    const id = seatAfterKey(plan, at(seats, section, label).id, key);
    expect(
      seatName(
        seats.find((s) => s.id === id)!,
        sections,
      ),
    ).toBe(to);
  });
});

describe("the ten-minute hold", () => {
  it("speaks once each at 5, 2 and 1 minutes", () => {
    const said: [number, string][] = [];
    for (let now = 600; now >= 0; now--) {
      const text = holdNotice(now + 1, now);
      if (text) said.push([now, text]);
    }
    expect(said).toEqual([
      [300, "5 minutes left to pay."],
      [120, "2 minutes left to pay."],
      [60, "1 minute left to pay."],
    ]);
  });
  it("says only the latest one after a sleeping laptop wakes up", () => {
    expect(holdNotice(400, 50)).toBe("1 minute left to pay.");
    expect(holdNotice(400, 0)).toBeNull();
    expect(holdNotice(40, 39)).toBeNull();
  });
  it("shows minutes and seconds", () => {
    expect([600, 65, 9, 0].map(clock)).toEqual([
      "10:00",
      "1:05",
      "0:09",
      "0:00",
    ]);
  });
});
