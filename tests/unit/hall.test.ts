import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  blocked,
  ease,
  flight,
  presetPose,
  seatPose,
  sectionPose,
  tourStops,
  type Pose,
} from "@/lib/hall/camera";
import { measure } from "@/lib/hall/dims";
import {
  chosenRuns,
  edges,
  eyeHeight,
  layoutHall,
  seatFacts,
  type HallSeat,
} from "@/lib/hall/layout";
import { roomFor, type RoomKind } from "@/lib/hall/kinds";
import { accents, clothFor, ink } from "@/lib/hall/palette";
import { Governor } from "@/lib/hall/quality";
import { seatTriangles } from "@/lib/hall/seats";
import {
  hallLimits,
  section,
  seatsOf,
  templates,
  type PlannedSection,
} from "@/lib/seating";

const rooms = Object.keys(edges) as RoomKind[];
/** Rooms with one stand. tests/unit/stadium.test.ts has the same rules for a
    stadium, whose stands are on every side of the pitch. */
const oneStand = rooms.filter((room) => room !== "sports");
const sizes = [
  [1, 1],
  [1, 12],
  [4, 6],
  [8, 1],
  [8, 9],
  [8, 10],
  [8, 12],
  [12, 11],
  [20, 24],
  [25, 24],
];
const hallSeats = (rows: number, columns: number): HallSeat[] =>
  Array.from({ length: rows * columns }, (_, index) => {
    const row = Math.floor(index / columns);
    const number = (index % columns) + 1;
    const letter = String.fromCharCode(65 + row);
    return {
      id: `${row}-${number}`,
      category_id: "one",
      section: "Main",
      row_label: letter,
      row_index: row,
      seat_number: number,
      columns,
      label: `${letter}${number}`,
      available: true,
    };
  });

describe("hall layout", () => {
  it.each(sizes)("keeps seats apart at %i×%i", (rows, columns) => {
    for (const room of rooms) {
      const { spots } = layoutHall(hallSeats(rows, columns), room);
      let nearest = Infinity;
      for (let a = 0; a < spots.length; a++)
        for (let b = 0; b < a; b++)
          nearest = Math.min(
            nearest,
            Math.hypot(spots[a].x - spots[b].x, spots[a].z - spots[b].z),
          );
      // A seat is 0.53 m wide, and rows need more than its depth.
      if (spots.length > 1) expect(nearest).toBeGreaterThan(0.55);
    }
  });

  it.each(sizes)(
    "lets every eye see the edge over the row ahead at %i×%i",
    (rows, columns) => {
      for (const room of rooms) {
        const edge = edges[room];
        const seats = hallSeats(rows, columns);
        const { spots } = layoutHall(seats, room);
        let least = Infinity;
        spots.forEach((spot, index) => {
          const row = seats[index].row_index;
          const eye = spot.y + eyeHeight;
          // The middle of the edge, and two metres to either side of it.
          for (const x of [0, -2, 2]) {
            const dx = x - spot.x;
            const dz = edge.z - spot.z;
            spots.forEach((ahead, other) => {
              if (seats[other].row_index !== row - 1) return;
              const t =
                ((ahead.x - spot.x) * dx + (ahead.z - spot.z) * dz) /
                (dx * dx + dz * dz);
              const off = Math.hypot(
                spot.x + dx * t - ahead.x,
                spot.z + dz * t - ahead.z,
              );
              if (off > 0.28) return;
              const line = eye + (edge.height - eye) * t;
              // Off to one side the row ahead curves up into the view a little.
              const allowed = x ? 0.1 : 0.12;
              least = Math.min(least, line - (ahead.y + eyeHeight) - allowed);
            });
          }
        });
        if (rows > 1) expect(least).toBeGreaterThanOrEqual(0);
      }
    },
  );

  it("never steps down towards the back, and never steps too high", () => {
    for (const room of oneStand) {
      const { floor } = layoutHall(hallSeats(25, 24), room);
      const heights = floor.map(({ y }) => y);
      heights.slice(1).forEach((height, row) => {
        expect(height - heights[row]).toBeGreaterThan(0);
        expect(height - heights[row]).toBeLessThanOrEqual(0.501);
      });
    }
  });

  it("puts seat 1 on the audience's left and opens an aisle at ten", () => {
    const wide = layoutHall(hallSeats(1, 10), "concert").spots;
    expect(wide[0].x).toBeLessThan(0);
    expect(wide[5].x - wide[4].x).toBeGreaterThan(1.6);
    const narrow = layoutHall(hallSeats(1, 9), "concert").spots;
    expect(narrow[5].x - narrow[4].x).toBeLessThan(0.6);
  });

  it("states facts that match the model", () => {
    const seats = hallSeats(8, 12);
    const { spots } = layoutHall(seats, "concert");
    const at = (label: string) =>
      seatFacts(spots[seats.findIndex((s) => s.label === label)], "concert");
    expect(at("A6").text).toBe(
      "About 3 m from the stage, 0.9 m left of the middle.",
    );
    expect(at("H12").distance).toBeGreaterThan(at("A12").distance);
    expect(at("A12").text).toMatch(/right of the middle\.$/);
    expect(
      seatFacts(layoutHall(hallSeats(1, 1), "cinema").spots[0], "cinema").text,
    ).toBe("About 5 m from the screen, in the middle.");
  });

  it("chooses a room from the event category", () => {
    expect(
      ["concert", "movie", "comedy", "sports", "other", "new"].map(roomFor),
    ).toEqual([
      "concert",
      "cinema",
      "comedy",
      "sports",
      "auditorium",
      "auditorium",
    ]);
  });
});

/** Halls with sections: the templates, and the largest that can be saved. */
const upstairs = { level: "balcony" } as const;
const beside = { beside: true } as const;
const sectioned: Record<string, PlannedSection[]> = {
  ...Object.fromEntries(templates.map((t) => [t.key, t.sections])),
  "one row under a balcony": [
    section("Stalls", 1, 1),
    section("Balcony", 1, 40, upstairs),
  ],
  "the deepest hall": [
    section("Stalls", 26, 10),
    section("Balcony", 12, 20, upstairs),
  ],
  "the widest hall": [
    section("Left", 6, 14),
    section("Centre", 8, 20, beside),
    section("Right", 6, 14, beside),
    section("Balcony", 4, 40, upstairs),
  ],
  "four bands": [
    section("Front", 8, 14),
    section("Rear", 8, 14),
    section("Circle", 5, 20, upstairs),
    section("Gallery", 5, 20, upstairs),
  ],
  "600 seats": [
    section("Left", 9, 12),
    section("Centre", 16, 14, { ...beside, aisles: [] }),
    section("Right", 9, 12, beside),
    section("Balcony", 5, 32, { ...upstairs, aisles: [8, 24] }),
  ],
};
const built = (name: string, room: RoomKind) => {
  const { seats, sections } = seatsOf({
    prices: [],
    sections: sectioned[name],
  });
  return { seats, layout: layoutHall(seats, room, sections) };
};

describe("a hall with sections", () => {
  it.each(Object.keys(sectioned))(
    "lets every eye see over heads: %s",
    (name) => {
      for (const room of oneStand) {
        const edge = edges[room];
        const { seats, layout } = built(name, room);
        const { spots, balcony, curve } = layout;
        const rows = Map.groupBy(
          spots.map((spot, index) => ({ spot, seat: seats[index] })),
          ({ seat }) => `${seat.section} ${seat.row_index}`,
        );
        let [heads, rail, nearest] = [Infinity, Infinity, Infinity];
        for (const spot of spots)
          for (const x of [0, -2, 2]) {
            const eye = spot.y + eyeHeight;
            const [dx, dz] = [x - spot.x, edge.z - spot.z];
            const long = dx * dx + dz * dz;
            const line = (t: number) => eye + (edge.height - eye) * t;
            for (const row of rows.values())
              for (const { spot: ahead } of row) {
                if (ahead === spot) continue;
                const [ax, az] = [ahead.x - spot.x, ahead.z - spot.z];
                const apart = Math.hypot(ax, az);
                if (ahead.level === spot.level)
                  nearest = Math.min(nearest, apart);
                // Beside you is not in front of you.
                const t = (ax * dx + az * dz) / long;
                if (t < 0.02 || apart < 0.7) continue;
                if (Math.hypot(dx * t - ax, dz * t - az) > 0.28) continue;
                heads = Math.min(heads, line(t) - (ahead.y + eyeHeight));
              }
            if (!balcony || spot.level === "floor") continue;
            // Where this line passes over the front of the balcony.
            const t = Array.from({ length: 400 }, (_, i) => i / 400).find(
              (t) =>
                Math.hypot(spot.x + dx * t, spot.z + dz * t + curve) <=
                balcony.front + 0.12,
            )!;
            rail = Math.min(rail, line(t) - balcony.rail);
          }
        expect(nearest).toBeGreaterThan(0.55);
        // The rule asks for 12 cm in the middle; far to the side less is left.
        expect(heads).toBeGreaterThan(0.08);
        expect(rail).toBeGreaterThan(0.03);
      }
    },
  );
  it("hangs the balcony over nobody and high enough to walk under", () => {
    for (const name of Object.keys(sectioned))
      for (const room of rooms) {
        const { layout } = built(name, room);
        const { balcony, spots, floor, curve } = layout;
        if (!balcony) continue;
        const below = spots.filter(({ level }) => level === "floor");
        const furthest = Math.max(
          ...below.map(({ x, z }) => Math.hypot(x, z + curve)),
        );
        expect(balcony.front - furthest).toBeGreaterThan(0.8);
        expect(balcony.under - floor.at(-1)!.y).toBeGreaterThan(2.2);
        const steps = balcony.steps.map(({ y }) => y);
        steps.slice(1).forEach((height, row) => {
          expect(height - steps[row]).toBeGreaterThan(0);
          expect(height - steps[row]).toBeLessThanOrEqual(0.721);
        });
      }
  });
  it("keeps the ends of the first row off the stage", () => {
    for (const name of Object.keys(sectioned))
      for (const room of oneStand) {
        const { layout } = built(name, room);
        const nearest = Math.min(...layout.spots.map(({ z }) => z));
        expect(nearest).toBeGreaterThan(edges[room].z + 0.8);
      }
  });
  it("has the same places without a word about sections", () => {
    // What a database from before sections answers.
    const seats = hallSeats(8, 12);
    const sections = [
      { name: "Main", level: "floor", beside: false, aisles: null },
    ] as const;
    expect(layoutHall(seats, "concert", [...sections]).spots).toEqual(
      layoutHall(seats, "concert").spots,
    );
  });
  it("says how high a seat on the balcony is", () => {
    const { seats, layout } = built("theatre", "auditorium");
    const last = layout.spots[seats.length - 10];
    expect(seatFacts(last, "auditorium").text).toBe(
      "About 22 m from the stage and 10 m up, 0.9 m right of the middle.",
    );
  });
});

describe("hall cameras", () => {
  const halls = rooms.flatMap((room) => [
    ...[
      [4, 6],
      [8, 12],
      [20, 24],
    ].map(([rows, columns]) => ({ room, name: `${rows}×${columns}` })),
    ...Object.keys(sectioned).map((name) => ({ room, name })),
  ]);
  it.each(halls)(
    "stay in the $room and clear of seats: $name",
    ({ room, name }) => {
      const [rows, columns] = name.split("×").map(Number);
      const layout = columns
        ? layoutHall(hallSeats(rows, columns), room)
        : built(name, room).layout;
      const dims = measure(layout, room);
      const { min, max } = dims.space;
      const inside = ({ x, y, z }: Pose["eye"]) =>
        [x, y, z].every((value, axis) => {
          const [low, high] = [
            [min.x, max.x],
            [min.y, max.y],
            [min.z, max.z],
          ][axis];
          return value > low - 1e-6 && value < high + 1e-6;
        });
      const presets = (["overview", "stage", "top"] as const).map((preset) =>
        presetPose(preset, dims, layout, 1.6),
      );
      const last = layout.spots.length - 1;
      const seated = [
        0,
        (columns || 6) - 1,
        Math.floor(last / 2),
        // The row below the front of the balcony, and the one behind it.
        layout.spots.findLastIndex(({ level }) => level === "floor"),
        layout.spots.findIndex(({ level }) => level === "balcony"),
        last,
      ]
        .filter((index, at, all) => index >= 0 && all.indexOf(index) === at)
        .map((index) =>
          seatPose(layout.spots[Math.min(index, last)], dims, 1.6),
        );
      const sections = layout.zones.map((zone) =>
        sectionPose(zone, dims, layout, 1.6),
      );
      for (const pose of [
        ...presets,
        ...sections,
        ...tourStops(dims, layout, 1.6),
      ])
        if (!inside(pose.eye) || blocked(pose.eye, dims, layout))
          expect.fail(`${room} ${name}: ${JSON.stringify(pose)}`);
      const eyes = [...presets, ...seated, ...sections.slice(-2)].map(
        ({ eye }) => eye,
      );
      for (const from of eyes)
        for (const to of eyes) {
          if (from === to) continue;
          const path = flight(from, to, dims, layout);
          expect(path(0)).toEqual(from);
          for (let step = 1; step < 80; step++) {
            const point = path(step / 80);
            // The first and last moments are inside one's own seat.
            const near = Math.min(
              Math.hypot(point.x - from.x, point.z - from.z),
              Math.hypot(point.x - to.x, point.z - to.z),
            );
            if (!inside(point) || (near > 0.5 && blocked(point, dims, layout)))
              expect.fail(`${room}: ${JSON.stringify({ from, to, point })}`);
          }
        }
    },
  );
  it("start and stop gently", () => {
    expect([ease(0), ease(0.5), ease(1)]).toEqual([0, 0.5, 1]);
    expect(ease(0.02)).toBeLessThan(0.001);
  });
});

describe("hall details", () => {
  it("joins the labels of neighbours", () => {
    const seats = hallSeats(2, 12);
    const texts = (ids: string[]) =>
      chosenRuns(seats, new Set(ids)).map(({ text }) => text);
    expect(texts(["0-5", "0-4", "0-7", "1-6"])).toEqual(["A4–5", "A7", "B6"]);
    expect(texts(["0-12", "1-1"])).toEqual(["A12", "B1"]);
    expect(texts([])).toEqual([]);
  });
  it("draws a seat with at most 400 triangles", () => {
    expect(seatTriangles()).toBeLessThanOrEqual(400);
  });
  it("repeats the dark theme's colours", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const dark = css.slice(css.indexOf('[data-theme="dark"] {'));
    const token = (name: string) =>
      new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`).exec(dark)?.[1];
    expect(ink).toEqual({
      chosen: token("action"),
      onChosen: token("on-action"),
      text: token("foreground"),
    });
    expect(accents).toEqual({
      concert: token("category-concert"),
      cinema: token("category-movie"),
      comedy: token("category-comedy"),
      sports: token("category-sports"),
      auditorium: token("category-other"),
    });
  });
  it("gives each price category its own colour", () => {
    const colors = clothFor([..."abcdefgh"]);
    expect(new Set(colors.values()).size).toBe(hallLimits.prices);
    expect([...colors.values()]).not.toContain(ink.chosen);
  });
});

describe("hall quality", () => {
  const run = (governor: Governor, frame: number, count: number) => {
    const levels = [];
    for (let i = 0; i < count; i++) {
      const level = governor.add(frame);
      if (level) levels.push(level);
    }
    return levels;
  };
  it("steps down when frames are slow and does not try again", () => {
    const governor = new Governor("medium");
    expect(run(governor, 34, 40)).toEqual(["low"]);
    expect(run(governor, 16.7, 400)).toEqual([]);
  });
  it("steps up only after steady quick frames", () => {
    const governor = new Governor("medium");
    expect(run(governor, 16.7, 40)).toEqual([]);
    expect(run(governor, 16.7, 40)).toEqual(["high"]);
    expect(run(governor, 40, 40)).toEqual(["medium"]);
    expect(run(governor, 16.7, 400)).toEqual([]);
  });
  it("ignores pauses and never raises a device that starts low", () => {
    const governor = new Governor("medium");
    expect(run(governor, 900, 100)).toEqual([]);
    expect(run(new Governor("low"), 8, 400)).toEqual([]);
  });
});
