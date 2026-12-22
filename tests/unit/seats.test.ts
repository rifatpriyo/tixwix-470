import { describe, expect, it } from "vitest";
import { bestSeats, listed, nearestFree } from "@/lib/best-seats";
import { clock, holdNotice } from "@/lib/hold";
import { seatAfterKey, seatPlan } from "@/lib/seat-map";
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
  const plan = seatPlan(hall("............", "............", "......"));
  it("curves towards the front and leaves an aisle", () => {
    const [front, , short] = plan.rows;
    const x = front.seats.map((s) => s.x);
    expect(x[6] - x[5]).toBeCloseTo(1.7);
    expect(x[1] - x[0]).toBeCloseTo(1);
    expect(x[0]).toBeCloseTo(-x[11]);
    expect(front.seats[0].rise).toBeGreaterThan(front.seats[5].rise);
    expect(plan.rise).toBe(front.seats[0].rise);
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
