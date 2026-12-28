// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import {
  along,
  arrange,
  pitch,
  rowDepth,
  walks,
  type Band,
} from "@/lib/arrangement";
import type { Level, Section } from "@/lib/reservations";
import {
  eyeHeight,
  type HallSeat,
  type Layout,
  type Point,
  type Spot,
} from "../layout";

/** The shape of the stadium and the place of every seat in it. The middle of the
    pitch is 0, 0. x runs along the pitch, z across it, and `s` runs to the right
    along a row, as the people in it see it, from the middle of the first stand.
    `offset` is how far a row is outside the first one. No three.js here. */

/** Half the length and half the width of the pitch, up to its lines. */
export const field = { x: 52.5, z: 34 };
/** From the lines of the pitch to the first row, beside it. */
const apart = 10;
/** Radius of the first row in the corners. Theirs is an ellipse, which puts
    seats on the corners of the pitch. */
const round = 14;
const firstFloor = 1.4;
/** A line of sight passes this far over the eyes in front. */
const clear = 0.128;
/** From the last floor of a tier up to the first floor of the next. */
const storey = 4.8;
const seatedHead = 1.35;

export type Tier = {
  /** Offsets of its front edge, its first row and the wall behind its last. */
  front: number;
  start: number;
  end: number;
  /** Floor of each row. */
  heights: number[];
  /** Top of the rail at the front edge. */
  rail: number;
};
/** One of our sections, in its place. */
export type BowlBlock = {
  name: string;
  level: Level;
  tier: 0 | 1;
  /** Which side: 0 and 1 face each other, 2 and 3 are the ends, then corners. */
  side: number;
  left: number;
  width: number;
  rows: number;
};
export type Sign = { text: string; x: number; y: number; z: number };
export type Bowl = {
  /** Half the straight part of the long sides and of the ends. */
  a: number;
  b: number;
  tiers: [Tier, Tier, Tier];
  roof: { inner: number; outer: number; low: number; high: number };
  blocks: BowlBlock[];
  /** Row letters. */
  signs: Sign[];
};
type Shape = Pick<Bowl, "a" | "b">;
export type Place = { x: number; z: number; turn: number };

const quarter = (offset: number) => (Math.PI / 2) * (round + offset);
export const around = ({ a, b }: Shape, offset: number) =>
  4 * (a + b + quarter(offset));

/** Sine and cosine of the direction out of the bowl, for its four sides. */
const outwards = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
/** The place `s` metres along the ring at this offset. */
export function ringAt(shape: Shape, offset: number, s: number): Place {
  const { a, b } = shape;
  const radius = round + offset;
  const corner = quarter(offset);
  const whole = around(shape, offset);
  // From the left end of the first stand's straight part.
  let left = (((s + a) % whole) + whole) % whole;
  for (let side = 0; ; side++) {
    const [half, out] = side % 2 ? [b, a] : [a, b];
    const [sin, cos] = outwards[side % 4];
    // A point `t` along this side, before the radius is added.
    const base = (t: number) => ({
      x: cos * t + sin * out,
      z: -sin * t + cos * out,
    });
    const turn = (side * Math.PI) / 2;
    if (left <= half * 2 || side === 4) {
      const { x, z } = base(left - half);
      return { x: x + sin * radius, z: z + cos * radius, turn };
    }
    left -= half * 2;
    if (left < corner) {
      const { x, z } = base(half);
      const angle = turn + left / radius;
      return {
        x: x + Math.sin(angle) * radius,
        z: z + Math.cos(angle) * radius,
        turn: angle,
      };
    }
    left -= corner;
  }
}
/** How far outside the first row a point is. Less than 0 is before it. */
export function offsetOf({ a, b }: Shape, x: number, z: number) {
  const [dx, dz] = [Math.abs(x) - a, Math.abs(z) - b];
  return (
    Math.hypot(Math.max(0, dx), Math.max(0, dz)) +
    Math.min(0, Math.max(dx, dz)) -
    round
  );
}
/** Outwards at a point, as the turn of a seat there. */
export function turnAt({ a, b }: Shape, x: number, z: number) {
  const [dx, dz] = [Math.abs(x) - a, Math.abs(z) - b];
  if (dx > 0 && dz > 0) return Math.atan2(Math.sign(x) * dx, Math.sign(z) * dz);
  return dx > dz ? (Math.sign(x) * Math.PI) / 2 : z < 0 ? Math.PI : 0;
}
/** Where the middle of each side is, in the order in which stands take them. */
export function middles(shape: Shape, offset: number) {
  const half = around(shape, offset) / 2;
  const corner = shape.a + quarter(offset) / 2;
  const end = shape.a + quarter(offset) + shape.b;
  return [0, half, end, -end, corner, -corner, half - corner, corner - half];
}
/** Metres from the nearest line of the pitch, over the ground. */
export const fromLines = (x: number, z: number) =>
  Math.hypot(
    Math.max(0, Math.abs(x) - field.x),
    Math.max(0, Math.abs(z) - field.z),
  );

/** Floors that let each row see the lines over the heads in front. */
function rake(rows: number, from: number, distance: number, most: number) {
  const heights = [from];
  for (let row = 1; row < rows; row++) {
    const before = heights[row - 1];
    const far = distance + (row - 1) * rowDepth;
    const needed =
      ((before + eyeHeight + clear) * (far + rowDepth)) / far - eyeHeight;
    heights.push(Math.min(before + most, needed));
  }
  return heights;
}
function tier(
  front: number,
  knees: number,
  heights: number[],
  rail: number,
): Tier {
  const start = front + knees;
  return {
    front,
    start,
    end: start + (heights.length - 1) * rowDepth + 0.95,
    heights,
    rail: heights[0] + rail,
  };
}

/** The stadium around these stands. */
function build(floor: Band[], upper: Band[]) {
  const widest = Math.max(0, ...[...floor, ...upper].map((one) => one.width));
  // Between the middle of a corner and the middle of an end, about an eighth of
  // the first row, there is the least room.
  const [a, b] = [field.x + apart - round, field.z + apart - round];
  const grown = Math.max(0, widest + 2.4 - (b + quarter(0) / 2));
  const shape = { a: a + grown, b: b + grown };
  const nearest = Math.min(
    apart + grown,
    round -
      Math.hypot(
        Math.max(0, field.x - shape.a),
        Math.max(0, field.z - shape.b),
      ),
  );
  const deepest = (bands: Band[], usual: number) =>
    Math.max(usual, ...bands.map(({ rows }) => rows));
  const rows = [deepest(floor, 18), deepest(upper, 12)];
  const low = tier(-1.1, 1.1, rake(rows[0], firstFloor, nearest, 0.7), 0.78);
  const next = (below: Tier, count: number, most: number) => {
    const front = below.end + 1.5;
    return tier(
      front,
      0.8,
      rake(count, below.heights.at(-1)! + storey, nearest + front + 0.8, most),
      0.68,
    );
  };
  const middle = next(low, rows[1], 0.85);
  const top = next(middle, Math.max(8, 34 - rows[0]), 0.85);
  const under = top.heights.at(-1)! + 4.6;
  return {
    ...shape,
    tiers: [low, middle, top] as Bowl["tiers"],
    roof: {
      inner: top.front + 0.6,
      outer: top.end + 7,
      low: under,
      high: under + 4,
    },
  };
}

/** The layout of a stadium. It answers the same questions as one of a hall. */
export function layoutStadium(
  seats: HallSeat[],
  sections?: Section[],
): Layout & { stadium: Bowl } {
  const { bands } = arrange(seats, sections, undefined, true);
  const levels = (["floor", "balcony"] as const).map((level) =>
    bands.filter((band) => band.level === level),
  );
  const shape = build(levels[0], levels[1]);
  const at = (tier: 0 | 1, side: number, row: number, s: number) => {
    const { start, heights } = shape.tiers[tier];
    const offset = start + row * rowDepth;
    const place = ringAt(shape, offset, middles(shape, offset)[side] + s);
    return { ...place, y: heights[row] };
  };
  const letters = new Map(
    seats.map((seat) => [`${seat.section} ${seat.row_index}`, seat.row_label]),
  );
  const blocks: BowlBlock[] = [];
  const signs: Sign[] = [];
  const known = new Map<string, { tier: 0 | 1; side: number; band: Band }>();
  levels.forEach((own, tier) =>
    own.forEach((band, side) => {
      for (const { name, level, left, width, rows } of band.blocks) {
        known.set(name, { tier: tier as 0 | 1, side, band });
        blocks.push({
          ...{ name, level, side, left, width, rows },
          tier: tier as 0 | 1,
        });
      }
      for (let row = 0; row < band.rows; row++) {
        const text = band.blocks
          .map(({ name }) => letters.get(`${name} ${row}`))
          .find(Boolean);
        if (text)
          for (const s of walks(band, row)) {
            const { x, y, z } = at(tier as 0 | 1, side, row, s);
            signs.push({ text, x, y: y + eyeHeight * 0.42, z });
          }
      }
    }),
  );
  const spots = seats.map((seat): Spot => {
    const { tier, side, band } = known.get(seat.section)!;
    const block = band.blocks.find(({ name }) => name === seat.section)!;
    return {
      ...at(tier, side, seat.row_index, along(block, seat.seat_number)),
      level: block.level,
    };
  });
  const point = ({ x, y, z }: Point) => ({ x, y, z });
  const { tiers } = shape;
  return {
    spots,
    curve: 0,
    floor: tiers[0].heights.map((y, row) => ({
      y,
      radius: round + row * rowDepth,
      letter: null,
      walks: [],
    })),
    balcony: null,
    zones: blocks.map(({ name, level, tier, side, left, width, rows }) => ({
      name,
      level,
      front: point(at(tier, side, 0, left + width / 2)),
      back: point(at(tier, side, rows - 1, left + width / 2)),
      width,
    })),
    top: tiers[2].heights.at(-1)!,
    halfWidth: shape.a + round + shape.roof.outer,
    back: shape.b + round + shape.roof.outer,
    stadium: { ...shape, blocks, signs },
  };
}

/** The outline of one of our sections from above, first its front row from left
    to right, then its last from right to left. `pad` moves it outwards. */
export function outline(bowl: Bowl, block: BowlBlock, pad = 0) {
  const { start, heights } = bowl.tiers[block.tier];
  const line = (row: number, more: number) => {
    const offset = start + row * rowDepth + more;
    const middle = middles(bowl, offset)[block.side] + block.left - pad;
    const long = block.width + pad * 2;
    const parts = Math.max(1, Math.round(long / 1.5));
    return Array.from({ length: parts + 1 }, (_, i): Point & Place => ({
      ...ringAt(bowl, offset, middle + (long * i) / parts),
      y: heights[row],
    }));
  };
  return {
    front: line(0, -0.48 - pad),
    back: line(block.rows - 1, 0.45 + pad),
  };
}

/** Where the seats of the other stands are: `n` of them in a row from `from` on,
    in the block with this number. Ours are left out, with a walk around them. */
export type Run = { from: number; n: number; block: number };
const lengths = [2, 3, 4];
export function sceneryRuns(bowl: Bowl, tier: 0 | 1 | 2, row: number): Run[] {
  const offset = bowl.tiers[tier].start + row * rowDepth;
  const whole = around(bowl, offset);
  const middle = middles(bowl, offset);
  const ours = bowl.blocks
    .filter((block) => block.tier === tier && block.rows > row)
    .flatMap(({ side, left, width }) =>
      [-whole, 0, whole].map((shift) => {
        const from = middle[side] + left + shift;
        return [from - 0.95, from + width + 0.95];
      }),
    )
    .sort((one, other) => one[0] - other[0]);
  const runs: Run[] = [];
  let from = -bowl.a;
  let block = 0;
  const add = (left: number, right: number) => {
    const n = Math.floor((right - left) / pitch);
    if (n > 1)
      runs.push({
        from: (left + right - n * pitch) / 2,
        n,
        block,
      });
  };
  for (let side = 0; side < 4; side++) {
    const half = side % 2 ? bowl.b : bowl.a;
    // The aisles stay straight, because the straight parts and the corners are
    // divided by themselves.
    for (const [long, parts] of [
      [half * 2, Math.round((half * 2) / 14)],
      [quarter(offset), lengths[tier]],
    ])
      for (let part = 0; part < parts; part++, block++) {
        let left = from + 0.6;
        from += long / parts;
        const right = from - 0.6;
        for (const [start, end] of ours) {
          if (end <= left || start >= right) continue;
          add(left, start);
          left = end;
        }
        add(left, right);
      }
  }
  return runs;
}

/** The top of whatever stands at this place: heads, a rail or the roof. What
    flies stays above it, so it also stays out of the space below the roof. */
export function solidAt(bowl: Bowl, x: number, z: number) {
  const offset = offsetOf(bowl, x, z);
  const { tiers, roof } = bowl;
  if (offset < tiers[0].front - 0.3) return 0.4;
  if (offset > roof.outer + 1.5) return 0.4;
  if (offset > roof.inner - 0.5)
    return (
      roof.low +
      ((roof.high - roof.low) * (offset - roof.inner)) /
        (roof.outer - roof.inner) +
      0.8
    );
  const own = tiers.findLast(({ front }) => offset >= front - 0.3) ?? tiers[0];
  if (offset < own.start - 0.45) return own.rail + 0.1;
  const row = Math.floor((offset - own.start + 0.5) / rowDepth);
  if (row >= own.heights.length)
    return own.heights.at(-1)! + (offset > own.end - 0.1 ? storey : seatedHead);
  return own.heights[row] + seatedHead;
}

/** In words, where this seat is. Measured on the model. */
export function stadiumFacts(spot: Spot) {
  const [x, z] = [Math.abs(spot.x), Math.abs(spot.z)];
  const distance = Math.hypot(fromLines(spot.x, spot.z), spot.y);
  const where =
    z > field.z && x <= field.x
      ? x < 12
        ? "near the halfway line"
        : x < 36
          ? "between the halfway line and the penalty area"
          : "level with the penalty area"
      : x > field.x && z <= field.z
        ? z < 12
          ? "behind the goal"
          : "beside the goal"
        : "near a corner of the pitch";
  return {
    distance,
    side: Math.min(x, z),
    text: `About ${Math.round(distance)} m from the pitch${
      spot.level === "balcony" ? ` and ${Math.round(spot.y)} m up` : ""
    }, ${where}.`,
  };
}
