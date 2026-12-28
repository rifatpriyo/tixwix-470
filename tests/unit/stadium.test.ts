import { describe, expect, it } from "vitest";
import { bestSeats, nearestFree } from "@/lib/best-seats";
import {
  blocked,
  flight,
  presetPose,
  seatPose,
  sectionPose,
  tourStops,
} from "@/lib/hall/camera";
import { measure } from "@/lib/hall/dims";
import { eyeHeight, layoutHall, seatFacts } from "@/lib/hall/layout";
import {
  field,
  fromLines,
  offsetOf,
  ringAt,
  sceneryRuns,
} from "@/lib/hall/stadium/bowl";
import {
  blockOrbit,
  homeOrbit,
  limited,
  orbitPose,
} from "@/lib/hall/stadium/cameras";
import {
  section,
  seatsOf,
  templates,
  type PlannedSection,
} from "@/lib/seating";

/** What tests/unit/hall.test.ts asks of a room with one stand, asked of a
    stadium with stands on every side. */

const beside = { beside: true } as const;
const upstairs = { level: "balcony" } as const;
const plans: Record<string, PlannedSection[]> = {
  ...Object.fromEntries(templates.map((t) => [t.key, t.sections])),
  "two long sides": [
    section("West A", 10, 15),
    section("West B", 10, 15, beside),
    section("East A", 10, 15),
    section("East B", 10, 15, beside),
  ],
  "eight stands": Array.from({ length: 8 }, (_, n) =>
    section(`Stand ${n + 1}`, 6, 12),
  ),
  "the deepest stands": [
    section("Low", 26, 12),
    section("High", 12, 20, upstairs),
  ],
  "the widest stands": [
    section("Left", 4, 20),
    section("Centre", 4, 20, beside),
    section("Right", 4, 20, beside),
    section("Opposite", 6, 40),
    section("High", 4, 30, upstairs),
  ],
  "600 seats": [
    section("Left", 9, 12),
    section("Centre", 16, 14, { ...beside, aisles: [] }),
    section("Right", 9, 12, beside),
    section("Balcony", 5, 32, { ...upstairs, aisles: [8, 24] }),
  ],
};
const built = (name: string) => {
  const { seats, sections } = seatsOf({ prices: [], sections: plans[name] });
  const layout = layoutHall(seats, "sports", sections);
  return { seats, sections, layout, bowl: layout.stadium! };
};
const names = Object.keys(plans);

describe("the stadium", () => {
  it("puts no seat on the pitch or in another seat", () => {
    for (const name of names) {
      const { layout, bowl } = built(name);
      const { spots } = layout;
      let nearest = Infinity;
      spots.forEach((spot, a) => {
        expect(fromLines(spot.x, spot.z)).toBeGreaterThan(4);
        for (let b = 0; b < a; b++) {
          const { x, y, z } = spots[b];
          if (Math.abs(y - spot.y) < 1.5)
            nearest = Math.min(nearest, Math.hypot(x - spot.x, z - spot.z));
        }
      });
      expect(nearest, name).toBeGreaterThan(0.55);
      // The seats that are not for sale leave room for the ones that are.
      let free = Infinity;
      let pitch = Infinity;
      bowl.tiers.forEach((tier, index) =>
        tier.heights.forEach((y, row) => {
          for (const run of sceneryRuns(bowl, index as 0 | 1 | 2, row))
            for (const seat of [0.5, run.n - 0.5]) {
              const { x, z } = ringAt(
                bowl,
                tier.start + row * 0.95,
                run.from + seat * 0.56,
              );
              pitch = Math.min(pitch, fromLines(x, z));
              for (const spot of spots)
                if (Math.abs(spot.y - y) < 0.1)
                  free = Math.min(free, Math.hypot(spot.x - x, spot.z - z));
            }
        }),
      );
      expect(pitch, name).toBeGreaterThan(4);
      expect(free, name).toBeGreaterThan(0.8);
    }
  });

  it("lets the first two stands face each other, and every seat the pitch", () => {
    const { seats, layout } = built("two long sides");
    const at = (label: string) =>
      layout.spots[
        seats.findIndex((seat) => `${seat.section} ${seat.label}` === label)
      ];
    const [west, east] = [at("West A C4"), at("East A C4")];
    expect(west.x).toBeCloseTo(-east.x);
    expect(west.z).toBeCloseTo(-east.z);
    expect(west.z).toBeGreaterThan(field.z);
    // Seat 1 is on the left of whoever sits there.
    expect(at("West A C1").x).toBeLessThan(at("West A C15").x);
    expect(at("East A C1").x).toBeGreaterThan(at("East A C15").x);
    expect(seatFacts(west, "sports").text).toBe(
      "About 12 m from the pitch, near the halfway line.",
    );
    for (const name of names)
      for (const { x, z, turn } of built(name).layout.spots) {
        // Straight ahead, the way to the pitch gets shorter.
        const ahead = [x - Math.sin(turn) * 3, z - Math.cos(turn) * 3];
        expect(fromLines(ahead[0], ahead[1])).toBeLessThan(fromLines(x, z) - 2);
      }
  });

  it("lets every eye see the pitch over the row and the rail in front", () => {
    for (const name of names) {
      const { layout, bowl } = built(name);
      const { spots } = layout;
      let [heads, rails] = [Infinity, Infinity];
      for (const spot of spots) {
        // The nearest point of the lines.
        const to = {
          x: Math.min(field.x, Math.max(-field.x, spot.x)),
          z: Math.min(field.z, Math.max(-field.z, spot.z)),
        };
        const [dx, dz] = [to.x - spot.x, to.z - spot.z];
        const long = dx * dx + dz * dz;
        const line = (t: number) => (spot.y + eyeHeight) * (1 - t);
        for (const ahead of spots) {
          const [ax, az] = [ahead.x - spot.x, ahead.z - spot.z];
          const t = (ax * dx + az * dz) / long;
          // Beside you or across the pitch is not in front of you.
          if (t < 0.01 || t > 1 || Math.hypot(ax, az) < 0.7) continue;
          if (Math.hypot(dx * t - ax, dz * t - az) > 0.28) continue;
          heads = Math.min(heads, line(t) - (ahead.y + eyeHeight));
        }
        const tier = bowl.tiers[spot.level === "balcony" ? 1 : 0];
        const t = Array.from({ length: 600 }, (_, i) => i / 600).find(
          (t) => offsetOf(bowl, spot.x + dx * t, spot.z + dz * t) <= tier.front,
        )!;
        rails = Math.min(rails, line(t) - tier.rail);
      }
      expect(heads, name).toBeGreaterThan(0.08);
      expect(rails, name).toBeGreaterThan(0);
    }
  });

  it("has steps that people can climb, in every tier", () => {
    for (const name of names)
      for (const { heights } of built(name).bowl.tiers)
        heights.slice(1).forEach((height, row) => {
          expect(height - heights[row]).toBeGreaterThan(0);
          expect(height - heights[row]).toBeLessThanOrEqual(0.851);
        });
  });

  it("keeps cameras and flights out of the stands and the roof", () => {
    for (const name of names) {
      const { layout, bowl } = built(name);
      const { zones, spots } = layout;
      const dims = measure(layout, "sports");
      for (const aspect of [0.85, 1.8]) {
        const home = homeOrbit(bowl, aspect);
        const around = [
          home,
          ...zones.map((zone) => blockOrbit(zone, bowl, aspect)),
        ].flatMap((orbit) =>
          Array.from({ length: 48 }, (_, i) =>
            orbitPose(
              bowl,
              limited(
                {
                  ...orbit,
                  turn: orbit.turn + (i % 12) * 0.55,
                  tilt: 0.05 + (i % 5) * 0.35,
                  far: orbit.far * [1, 0.4, 2, 5][i % 4],
                },
                bowl,
                home.far,
              ),
            ),
          ),
        );
        const stops = [
          ...(["overview", "stage", "top"] as const).map((preset) =>
            presetPose(preset, dims, layout, aspect),
          ),
          ...zones.map((zone) => sectionPose(zone, dims, layout, aspect)),
        ];
        for (const { eye } of [
          ...around,
          ...stops,
          ...tourStops(dims, layout, aspect),
        ])
          if (blocked(eye, dims, layout))
            expect.fail(`${name}: ${JSON.stringify(eye)}`);
        const eyes = [
          ...stops,
          ...[0, spots.length >> 1, spots.length - 1].map((index) =>
            seatPose(spots[index], dims, aspect),
          ),
        ].map(({ eye }) => eye);
        for (const from of eyes)
          for (const to of eyes) {
            if (from === to) continue;
            const path = flight(from, to, dims, layout);
            for (let step = 1; step < 120; step++) {
              const point = path(step / 120);
              const near = Math.min(
                Math.hypot(point.x - from.x, point.z - from.z),
                Math.hypot(point.x - to.x, point.z - to.z),
              );
              if (near > 0.5 && blocked(point, dims, layout))
                expect.fail(`${name}: ${JSON.stringify({ from, to, point })}`);
            }
          }
      }
    }
  });

  it("finds the best seats in the middle of a stand", () => {
    const { seats, sections } = built("two long sides");
    const categories = [
      { id: seats[0].category_id, price_minor: 1000 },
    ] as Parameters<typeof bestSeats>[1];
    const all = seats.map((seat) => ({
      ...seat,
      category_id: seats[0].category_id,
    }));
    const { seats: found } = bestSeats(
      all,
      categories,
      { count: 2 },
      sections,
      true,
    ) as { seats: typeof all };
    expect(found).toHaveLength(2);
    for (const { row_index } of found) {
      expect(row_index).toBeGreaterThanOrEqual(3);
      expect(row_index).toBeLessThanOrEqual(6);
    }
    // Next to the middle of the stand, which is between its two sections.
    const numbers = found.map(({ seat_number }) => seat_number);
    expect(
      found[0].section.endsWith("A")
        ? Math.min(...numbers)
        : 16 - Math.max(...numbers),
    ).toBeGreaterThanOrEqual(13);
    // Whoever loses a seat gets one in the same stand, not across the pitch.
    const lost = all.filter(
      (seat) => seat.section === "West A" && seat.row_index === 9,
    );
    const [swap] = nearestFree(
      [lost[0]],
      all,
      [],
      sections,
      true,
    ) as typeof all;
    expect(swap.section).toMatch(/^West/);
  });
});
