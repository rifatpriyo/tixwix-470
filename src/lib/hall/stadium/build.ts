// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import * as THREE from "three";
import { rowDepth } from "@/lib/arrangement";
import type { Color } from "../kit";
import type { Beam, Lamp } from "../rooms";
import {
  around,
  field,
  middles,
  outline,
  ringAt,
  sceneryRuns,
  type Bowl,
  type BowlBlock,
} from "./bowl";
import { dice, margin } from "./paint";

/** Everything in the stadium that stands still, collected into a few shapes. */

type P3 = [number, number, number];
const ink = new THREE.Color();

/** Triangles that become one draw call. */
export class Mass {
  private position: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private uv: number[] = [];
  /** Four corners in turn. */
  quad(
    a: P3,
    b: P3,
    c: P3,
    d: P3,
    color: Color | [Color, Color],
    uv?: [number, number, number, number],
  ) {
    const [ux, uy, uz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const [vx, vy, vz] = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const long = Math.hypot(...n) || 1;
    // With two colours, a and b have the first and c and d the second.
    const [low, high] = Array.isArray(color) ? color : [color, color];
    const from = ink.set(low).toArray();
    const to = ink.set(high).toArray();
    const [u0, v0, u1, v1] = uv ?? [0, 0, 0, 0];
    for (const [point, tone, u, v] of [
      [a, from, u0, v0],
      [b, from, u1, v0],
      [c, to, u1, v1],
      [a, from, u0, v0],
      [c, to, u1, v1],
      [d, to, u0, v1],
    ] as [P3, number[], number, number][]) {
      this.position.push(...point);
      this.normal.push(n[0] / long, n[1] / long, n[2] / long);
      this.color.push(tone[0], tone[1], tone[2]);
      this.uv.push(u, v);
    }
  }
  box(size: P3, at: P3, turn: number, color: Color) {
    const [w, h, d] = size.map((one) => one / 2);
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const p = (x: number, y: number, z: number): P3 => [
      at[0] + x * w * cos + z * d * sin,
      at[1] + y * h,
      at[2] - x * w * sin + z * d * cos,
    ];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), color);
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), color);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), color);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), color);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), color);
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), color);
  }
  /** A bar with three or more sides. */
  bar(from: P3, to: P3, radius: number, color: Color, sides = 4) {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const along = b.clone().sub(a).normalize();
    const side = new THREE.Vector3(0, 1, 0);
    if (Math.abs(along.y) > 0.9) side.set(1, 0, 0);
    side.cross(along).normalize();
    const up = along.clone().cross(side);
    const at = (end: THREE.Vector3, i: number): P3 => {
      const angle = (i / sides) * Math.PI * 2;
      return end
        .clone()
        .addScaledVector(side, Math.cos(angle) * radius)
        .addScaledVector(up, Math.sin(angle) * radius)
        .toArray();
    };
    for (let i = 0; i < sides; i++)
      this.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), color);
  }
  shape() {
    const shape = new THREE.BufferGeometry();
    const put = (name: string, list: number[], size: number) =>
      shape.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    put("position", this.position, 3);
    put("normal", this.normal, 3);
    put("color", this.color, 3);
    put("uv", this.uv, 2);
    return shape;
  }
}

/** Stations around the ring. The straight parts and the corners are divided by
    themselves, so that strips at different offsets fit together. */
type Station = { x: number; z: number; sin: number; cos: number; s: number };
function stations({ a, b }: Bowl, straight: number, corner: number) {
  const list: Station[] = [];
  let s = -a;
  for (let side = 0; side < 4; side++) {
    const [half, out] = side % 2 ? [b, a] : [a, b];
    const angle = (side * Math.PI) / 2;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const parts = Math.max(1, Math.round((half * 2) / straight));
    for (let i = 0; i < parts; i++) {
      const t = -half + (half * 2 * i) / parts;
      list.push({
        x: cos * t + sin * out,
        z: -sin * t + cos * out,
        sin,
        cos,
        s: s + half + t,
      });
    }
    s += half * 2;
    for (let i = 0; i < corner; i++) {
      const more = ((Math.PI / 2) * i) / corner;
      list.push({
        x: cos * half + sin * out,
        z: -sin * half + cos * out,
        sin: Math.sin(angle + more),
        cos: Math.cos(angle + more),
        // Measured half way up the bowl, for textures.
        s: s + more * 40,
      });
    }
    s += (Math.PI / 2) * 40;
  }
  return { list, whole: s + a };
}
type Ring = ReturnType<typeof stations>;
const radius = 14;
const on = ({ x, z, sin, cos }: Station, offset: number, y: number): P3 => [
  x + sin * (radius + offset),
  y,
  z + cos * (radius + offset),
];
/** A band all the way around, from one offset and height to another. */
function strip(
  mass: Mass,
  { list, whole }: Ring,
  [o1, y1]: [number, number],
  [o2, y2]: [number, number],
  color: Color | [Color, Color] | ((index: number) => Color),
  /** Metres that a texture is wide, and how often it repeats upwards. */
  texture?: [number, number],
) {
  list.forEach((from, i) => {
    const to = list[(i + 1) % list.length];
    const wide = texture ? Math.round(whole / texture[0]) / whole : 0;
    const end = i + 1 === list.length ? list[0].s + whole : to.s;
    mass.quad(
      on(from, o1, y1),
      on(to, o1, y1),
      on(to, o2, y2),
      on(from, o2, y2),
      typeof color === "function" ? color(i) : color,
      texture && [from.s * wide, 0, end * wide, texture[1]],
    );
  });
}

const tones = {
  tread: "#69748a",
  riser: "#495264",
  wall: "#56627a",
  dark: "#2c3750",
  steel: "#7486a8",
  roof: ["#33405a", "#2d3950"],
  apron: "#46546d",
};

export type Built = {
  solid: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  concourse: THREE.BufferGeometry;
  facade: THREE.BufferGeometry;
  boards: THREE.BufferGeometry;
  ribbon: THREE.BufferGeometry;
  strips: THREE.BufferGeometry;
  nets: THREE.BufferGeometry;
  screens: THREE.BufferGeometry;
  /** What hides a stand from a camera outside. Only the mouse finds it. */
  shell: THREE.BufferGeometry;
  /** Light that rises from the edge of our stands. */
  curtain: THREE.BufferGeometry;
  lamps: Lamp[];
  beams: Beam[];
};

/** The colour of a block of other seats: quiet, and darker further up. */
const cloth = ["#515a6c", "#474f61", "#3d4556"];
export function quiet(tier: number, block: number) {
  const random = dice(tier * 100 + block + 1);
  return new THREE.Color(cloth[tier]).offsetHSL(
    (random() - 0.5) * 0.05,
    (random() - 0.5) * 0.08,
    (random() - 0.5) * 0.05,
  );
}

export function buildBowl(
  bowl: Bowl,
  screen: { width: number; height: number; y: number; z: number },
  accent: string,
  /** The colour of a row of one of our sections. */
  priced: (block: BowlBlock, row: number) => THREE.Color,
): Built {
  const { tiers, roof } = bowl;
  const [
    solid,
    glow,
    concourse,
    facade,
    boards,
    ribbon,
    strips,
    shell,
    curtain,
  ] = Array.from({ length: 9 }, () => new Mass());
  const plain = stations(bowl, 1000, 9);
  const fine = stations(bowl, 6, 8);

  // The ground: green around the pitch, and a dark square around the walls.
  const [gx, gz] = [bowl.a + radius, bowl.b + radius];
  solid.quad(
    [-gx, -0.03, gz],
    [gx, -0.03, gz],
    [gx, -0.03, -gz],
    [-gx, -0.03, -gz],
    tones.apron,
  );
  const near = new THREE.Color("#3a5a92").lerp(new THREE.Color(accent), 0.25);
  strip(
    glow,
    plain,
    [roof.outer - 1, -0.05],
    [roof.outer + 34, -0.05],
    [near, "#22335a"],
  );
  strip(
    glow,
    plain,
    [roof.outer + 34, -0.05],
    [roof.outer + 500, -0.05],
    ["#22335a", "#2c4066"],
  );
  strip(
    glow,
    plain,
    [roof.outer + 5, 0],
    [roof.outer + 5.6, 0],
    new THREE.Color(accent).multiplyScalar(0.6),
  );

  tiers.forEach((tier, index) => {
    const { front, start, end, heights, rail } = tier;
    const [first, last] = [heights[0], heights.at(-1)!];
    const next = tiers[index + 1];
    strip(solid, plain, [front, first], [start - 0.5, first], tones.tread);
    heights.forEach((y, row) => {
      const offset = start + row * rowDepth;
      if (row)
        strip(
          solid,
          plain,
          [offset - 0.5, heights[row - 1]],
          [offset - 0.5, y],
          tones.riser,
        );
      strip(
        solid,
        plain,
        [offset - 0.5, y],
        [row === heights.length - 1 ? end : offset + 0.45, y],
        tones.tread,
      );
    });
    // The front edge, with a rail that nobody has to look through.
    strip(
      solid,
      plain,
      [front, index ? first - 1.15 : -0.03],
      [front, first + 0.1],
      tones.wall,
    );
    strip(solid, plain, [front, rail - 0.07], [front, rail], "#9aa9c4");
    strip(solid, plain, [front + 0.07, rail], [front, rail], "#9aa9c4");
    const whole = around(bowl, front);
    const posts = Math.round(whole / 3);
    for (let i = 0; i < posts; i++) {
      const { x, z, turn } = ringAt(bowl, front, (i * whole) / posts);
      const [dx, dz] = [Math.cos(turn) * 0.03, -Math.sin(turn) * 0.03];
      solid.quad(
        [x - dx, first, z - dz],
        [x + dx, first, z + dz],
        [x + dx, rail, z + dz],
        [x - dx, rail, z - dz],
        "#8493af",
      );
    }
    // The wall behind the last row: lit rooms below the next tier, or a dark
    // back wall under the roof.
    strip(solid, plain, [end, last], [end, last + 1.1], tones.wall);
    if (next) {
      const under = next.heights[0] - 1.15;
      strip(
        concourse,
        plain,
        [end, last + 1.1],
        [end, under],
        "#ffffff",
        [40, 1],
      );
      strip(solid, plain, [end, under], [next.front, under], tones.dark);
      strip(
        ribbon,
        plain,
        [next.front - 0.12, under + 0.12],
        [next.front - 0.12, next.heights[0] - 0.02],
        "#ffffff",
        [-64, 1],
      );
    } else {
      const roofAt =
        roof.low +
        ((roof.high - roof.low) * (end - roof.inner)) /
          (roof.outer - roof.inner);
      strip(solid, plain, [end, last + 1.1], [end, roofAt], tones.dark);
      strip(
        glow,
        plain,
        [end - 0.06, last + 1.5],
        [end - 0.06, last + 1.72],
        "#c9d9f2",
      );
    }
    // Aisles are lighter than the steps, as painted stairs are.
    heights.forEach((y, row) => {
      const runs = sceneryRuns(bowl, index as 0 | 1 | 2, row);
      const offset = start + row * rowDepth;
      runs.forEach(({ from }, i) => {
        const before = runs[(i + runs.length - 1) % runs.length];
        const gap = from - (before.from + before.n * 0.56);
        if (gap < 0.6 || gap > 2.4) return;
        const [left, right] = [from - gap / 2 - 0.42, from - gap / 2 + 0.42];
        const at = (s: number, more: number): P3 => {
          const { x, z } = ringAt(bowl, offset + more, s);
          return [x, y + 0.012, z];
        };
        solid.quad(
          at(left, -0.5),
          at(right, -0.5),
          at(right, 0.4),
          at(left, 0.4),
          "#6f7b93",
        );
      });
      // The other seats as one ribbon in a row, for the cheapest drawing.
      for (const { from, n, block } of runs) {
        const long = n * 0.56;
        const color = quiet(index, block);
        const parts = Math.max(1, Math.round(long / 5));
        for (let i = 0; i < parts; i++) {
          const [left, right] = [i, i + 1].map(
            (part) => from + (long * part) / parts,
          );
          const at = (s: number, more: number, up: number): P3 => {
            const { x, z } = ringAt(bowl, offset + more, s);
            return [x, y + up, z];
          };
          const [u0, u1] = [i, i + 1].map((part) => (n * part) / parts / 4);
          strips.quad(
            at(left, 0.2, 0.42),
            at(right, 0.2, 0.42),
            at(right, 0.3, 0.92),
            at(left, 0.3, 0.92),
            color,
            [u0, 0.5, u1, 1],
          );
          strips.quad(
            at(left, -0.24, 0.42),
            at(right, -0.24, 0.42),
            at(right, 0.2, 0.42),
            at(left, 0.2, 0.42),
            color,
            [u0, 0, u1, 0.44],
          );
        }
      }
    });
  });

  // Our own stands: their floor in the colour of the price, and a lit edge.
  for (const block of bowl.blocks) {
    const { start, heights } = tiers[block.tier];
    const bright = (row: number) =>
      priced(block, row)
        .clone()
        .lerp(new THREE.Color("#ffffff"), 0.12)
        .multiplyScalar(1.7);
    const line = (row: number, more: number, pad: number) => {
      const offset = start + row * rowDepth + more;
      const left = middles(bowl, offset)[block.side] + block.left - pad;
      return (s: number) => ringAt(bowl, offset, left + s);
    };
    for (let row = 0; row < block.rows; row++) {
      const y = heights[row] + 0.02;
      const [low, high] = [line(row, -0.49, 0.3), line(row, 0.45, 0.3)];
      const long = block.width + 0.6;
      const parts = Math.max(1, Math.round(long / 2));
      const tone = priced(block, row).clone().multiplyScalar(0.62);
      for (let i = 0; i < parts; i++) {
        const [a, b] = [(long * i) / parts, (long * (i + 1)) / parts];
        const at = ({ x, z }: { x: number; z: number }): P3 => [x, y, z];
        glow.quad(at(low(a)), at(low(b)), at(high(b)), at(high(a)), tone);
      }
      // Up both sides, from the nose of one step to the next.
      const [from, to] = [line(row, -0.5, 0.62), line(row + 1, -0.5, 0.62)];
      const up = heights[row + 1] ?? heights[row];
      const last = row === block.rows - 1;
      for (const s of [0, block.width + 0.94]) {
        const at = ({ x, z }: { x: number; z: number }, height: number): P3 => [
          x,
          height + 0.09,
          z,
        ];
        const end = last ? heights[row] : up;
        glow.quad(
          at(from(s), heights[row]),
          at(from(s + 0.3), heights[row]),
          at(to(s + 0.3), end),
          at(to(s), end),
          bright(row),
        );
      }
    }
    const { front, back } = outline(bowl, block, 0.62);
    const edge = [...front, ...back.toReversed(), front[0]];
    edge.slice(1).forEach((to, i) => {
      const from = edge[i];
      curtain.quad(
        [from.x, from.y, from.z],
        [to.x, to.y, to.z],
        [to.x, to.y + 9, to.z],
        [from.x, from.y + 9, from.z],
        priced(block, 0),
        [0, 0, 1, 1],
      );
    });
    for (const [points, out, row] of [
      [front, 0.16, 0],
      [back, -0.16, block.rows - 1],
    ] as const)
      points.slice(1).forEach((to, i) => {
        const from = points[i];
        const at = (
          { x, y, z, turn }: (typeof points)[number],
          more: number,
        ): P3 => [
          x + Math.sin(turn) * more,
          y + 0.1,
          z + Math.cos(turn) * more,
        ];
        glow.quad(
          at(from, 0),
          at(to, 0),
          at(to, out),
          at(from, out),
          bright(row),
        );
      });
  }

  // The roof, its frame and its lights.
  const panel = (i: number) => tones.roof[(i >> 1) % 2];
  strip(solid, fine, [roof.inner, roof.low], [roof.outer, roof.high], panel);
  strip(
    solid,
    fine,
    [roof.inner, roof.low - 1.4],
    [roof.inner, roof.low],
    tones.steel,
  );
  strip(
    glow,
    fine,
    [roof.inner + 0.3, roof.low - 1.1],
    [roof.inner + 0.3, roof.low - 0.4],
    new THREE.Color("#e8f2ff").multiplyScalar(1.5),
  );
  // Its inner lip also shines from above, as a thin line.
  strip(
    glow,
    fine,
    [roof.inner, roof.low + 0.06],
    [roof.inner + 0.45, roof.low + 0.12],
    "#a9c6ee",
  );
  const beam = new THREE.Color(accent).multiplyScalar(0.9);
  strip(
    glow,
    fine,
    [roof.outer + 0.05, roof.high - 0.35],
    [roof.outer + 0.05, roof.high + 0.35],
    beam,
  );
  const wide = around(bowl, roof.inner);
  const trusses = 48;
  const slope = (roof.high - roof.low) / (roof.outer - roof.inner);
  fine.list.forEach((station, i) => {
    if (i % 2) return;
    // Under the roof two chords with braces between them, and a rib on top.
    const at = (t: number, down: number): P3 => {
      const offset = roof.inner + (roof.outer - roof.inner) * t;
      return on(
        station,
        offset,
        roof.low + slope * (offset - roof.inner) - down,
      );
    };
    solid.bar(at(0, 0.25), at(1, 0.25), 0.16, tones.steel);
    solid.bar(at(0, 1.3), at(0.75, 1.9), 0.13, tones.steel);
    for (let brace = 0; brace < 5; brace++) {
      const [t, more] = [brace * 0.15, 0.6 * brace * 0.2];
      solid.bar(at(t, 1.3 + more), at(t + 0.075, 0.25), 0.07, tones.steel, 3);
      solid.bar(
        at(t + 0.075, 0.25),
        at(t + 0.15, 1.42 + more),
        0.07,
        tones.steel,
        3,
      );
    }
    solid.bar(at(0, -0.12), at(1, -0.12), 0.14, "#43516d", 3);
  });
  // The wall outside, with columns that lean out to carry the roof.
  const wall = roof.high - 1.4;
  strip(facade, fine, [roof.outer - 1, -0.05], [roof.outer - 1, wall], "#fff", [
    64,
    Math.round(wall / 6) / 4,
  ]);
  strip(
    solid,
    fine,
    [roof.outer - 1, wall],
    [roof.outer - 0.2, roof.high],
    tones.dark,
  );
  strip(solid, plain, [tiers[2].end, 0.01], [roof.outer - 1, 0.01], tones.dark);
  fine.list.forEach((station, i) => {
    if (i % 2 === 0)
      solid.bar(
        on(station, roof.outer + 2.4, 0),
        on(station, roof.outer + 0.3, roof.high - 0.3),
        0.5,
        "#34415c",
        6,
      );
  });
  strip(shell, plain, [roof.inner, roof.low], [roof.outer, roof.high], "#fff");
  strip(shell, plain, [roof.outer, 0], [roof.outer, roof.high], "#fff");

  // Boards beside the pitch. They end before the corners.
  const beside = 5;
  const face = (
    mass: Mass,
    from: [number, number],
    to: [number, number],
    low: number,
    high: number,
    color: Color,
    uv?: [number, number, number, number],
  ) =>
    mass.quad(
      [from[0], low, from[1]],
      [to[0], low, to[1]],
      [to[0], high, to[1]],
      [from[0], high, from[1]],
      color,
      uv,
    );
  for (let side = 0; side < 4; side++) {
    const [out, half] =
      side % 2
        ? [field.x + beside, field.z - 3]
        : [field.z + beside, field.x - 3];
    const turn = (side * Math.PI) / 2;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const at = (t: number, more: number): [number, number] => [
      cos * t + sin * (out + more),
      -sin * t + cos * (out + more),
    ];
    const times = Math.round((half * 2) / 22);
    // Seen from the pitch, so its left end is on our right.
    face(boards, at(half, 0), at(-half, 0), 0.06, 0.92, "#ffffff", [
      ...([side * 0.25, 0, side * 0.25 + times, 1] as const),
    ]);
    face(solid, at(-half, 0.12), at(half, 0.12), 0, 0.94, "#3b4860");
    const [a, b, c, d] = [
      at(half, 0),
      at(-half, 0),
      at(-half, 0.12),
      at(half, 0.12),
    ].map(([x, z]): P3 => [x, 0.94, z]);
    solid.quad(a, b, c, d, "#55637f");
  }
  // Two dugouts, low enough to look over.
  for (const x of [-15, 15]) {
    const z = -(field.z + 8.1);
    solid.box([10, 0.12, 1.9], [x, 1.62, z], 0, "#8492ab");
    solid.box([10, 1.6, 0.1], [x, 0.8, z - 0.9], 0, "#33415c");
    for (const end of [-1, 1])
      solid.box([0.08, 1.6, 1.8], [x + end * 4.96, 0.8, z], 0, "#4b5b7a");
    for (let seat = 0; seat < 13; seat++) {
      const at = x - 4.2 + seat * 0.7;
      solid.box([0.52, 0.1, 0.46], [at, 0.42, z - 0.35], 0, "#8c2f3d");
      solid.box([0.52, 0.62, 0.1], [at, 0.75, z - 0.62], 0, "#8c2f3d");
    }
  }
  // Goals with nets.
  const threads: number[] = [];
  const thread = (from: P3, to: P3) => threads.push(...from, ...to);
  for (const side of [-1, 1]) {
    const x = side * field.x;
    const [tall, half] = [2.44, 3.66];
    const deep = (t: number) => x + side * (0.9 + 1.1 * t);
    for (const z of [-half, half]) {
      solid.bar([x, 0, z], [x, tall, z], 0.06, "#ffffff", 8);
      solid.bar([x, tall, z], [deep(0), tall, z], 0.025, "#c9d2dd");
      solid.bar([deep(0), tall, z], [deep(1), 0, z], 0.025, "#c9d2dd");
    }
    solid.bar([x, tall, -half - 0.06], [x, tall, half + 0.06], 0.06, "#fff", 8);
    solid.bar([deep(1), 0.03, -half], [deep(1), 0.03, half], 0.025, "#c9d2dd");
    for (let i = 0; i <= 36; i++) {
      const z = -half + (i * half * 2) / 36;
      thread([x, tall, z], [deep(0), tall, z]);
      thread([deep(0), tall, z], [deep(1), 0, z]);
    }
    for (let i = 0; i <= 12; i++) {
      const [y, back] = [tall * (1 - i / 12), deep(i / 12)];
      thread([back, y, -half], [back, y, half]);
      for (const z of [-half, half]) {
        thread([x, y, z], [back, y, z]);
        if (i < 5) {
          const between = x + (deep(0) - x) * (i / 4);
          thread([between, tall, z], [between, 0, z]);
          if (z < 0) thread([between, tall, -half], [between, tall, half]);
        }
      }
    }
  }
  const nets = new THREE.BufferGeometry();
  nets.setAttribute("position", new THREE.Float32BufferAttribute(threads, 3));

  // Two screens under the roof, one over each end.
  const pictures = new Mass();
  for (const side of [-1, 1]) {
    const x = side * screen.z;
    const [w, h] = [screen.width / 2, screen.height / 2];
    pictures.quad(
      [x, screen.y - h, -side * w],
      [x, screen.y - h, side * w],
      [x, screen.y + h, side * w],
      [x, screen.y + h, -side * w],
      "#ffffff",
      [0, 0, 1, 1],
    );
    solid.box(
      [0.5, screen.height + 0.7, screen.width + 0.7],
      [x + side * 0.34, screen.y, 0],
      0,
      "#161d2b",
    );
    for (const z of [-6, 6])
      solid.bar(
        [x + side * 0.4, screen.y + h, z],
        [x + side * 1.4, roof.low + 0.2, z],
        0.12,
        tones.steel,
      );
  }

  const lamps = Array.from({ length: trusses }, (_, i): Lamp => {
    const { x, z } = ringAt(bowl, roof.inner + 0.3, (i * wide) / trusses);
    return {
      at: { x, y: roof.low - 0.75, z },
      color: "#cfe2ff",
      size: 4.4 + (i % 3) * 0.9,
    };
  });
  const random = dice(17);
  const beams = Array.from({ length: 12 }, (_, i): Beam => {
    const { x, z } = ringAt(bowl, roof.inner + 0.3, ((i + 0.5) * wide) / 12);
    return {
      from: { x, y: roof.low - 0.9, z },
      to: { x: (random() - 0.5) * 74, y: 0.1, z: (random() - 0.5) * 46 },
      radius: 11,
      color: "#d5e5ff",
      strength: 0.34,
    };
  });
  return {
    solid: solid.shape(),
    glow: glow.shape(),
    concourse: concourse.shape(),
    facade: facade.shape(),
    boards: boards.shape(),
    ribbon: ribbon.shape(),
    strips: strips.shape(),
    nets,
    screens: pictures.shape(),
    shell: shell.shape(),
    curtain: curtain.shape(),
    lamps,
    beams,
  };
}

/** The pitch itself, with some grass outside its lines. */
export function grassShape() {
  const shape = new THREE.PlaneGeometry(
    (field.x + margin) * 2,
    (field.z + margin) * 2,
  );
  shape.rotateX(-Math.PI / 2);
  return shape;
}
/** A night sky: the glow of a city low down, and stars. */
export function skyShape() {
  const dome = new THREE.SphereGeometry(800, 32, 20);
  const position = dome.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const [low, middle, high] = ["#6284b4", "#2a4270", "#0d1833"].map(
    (one) => new THREE.Color(one),
  );
  for (let i = 0; i < position.count; i++) {
    const up = Math.max(0, position.getY(i) / 800);
    ink
      .copy(low)
      .lerp(middle, Math.min(1, up / 0.22) ** 0.7)
      .lerp(high, Math.max(0, Math.min(1, (up - 0.15) / 0.5)))
      .toArray(colors, i * 3);
  }
  dome.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const random = dice(3);
  const points = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    const [angle, up] = [random() * Math.PI * 2, 0.1 + random() * 1.25];
    points.set(
      [
        Math.cos(angle) * Math.cos(up) * 780,
        Math.sin(up) * 780,
        Math.sin(angle) * Math.cos(up) * 780,
      ],
      i * 3,
    );
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute("position", new THREE.BufferAttribute(points, 3));
  return { dome, stars };
}
