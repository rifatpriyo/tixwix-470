import * as THREE from "three";
import { rowDepth } from "@/lib/arrangement";
import type { Dims } from "./dims";
import { Kit, type Color } from "./kit";
import {
  eyeHeight,
  floorAt,
  type Layout,
  type Point,
  type Step,
} from "./layout";

/** The five rooms. Each is shapes in a Kit plus a list of what gives light. */

type Spot = {
  from: Point;
  to: Point;
  color: Color;
  /** Candela. */
  power: number;
  angle: number;
};
export type Beam = {
  from: Point;
  to: Point;
  radius: number;
  color: Color;
  strength: number;
};
export type Lamp = { at: Point; color: Color; size: number };
export type RoomLight = {
  /** The one light that casts shadows. */
  key: Spot;
  more: Spot[];
  beams: Beam[];
  /** Points that flare. */
  lamps: Lamp[];
  /** General light with the house lights up: from above and from below. */
  house: { sky: Color; ground: Color; power: number };
  /** How much of it stays when they are down. */
  down: number;
  background: string;
  /** Light the picture throws back into the room, in candela. */
  /** Light the screen throws into the room. It grows slower than the screen,
      or the front rows of a large hall would lose their own colour. */
  spill: number;
};

const p = (x: number, y: number, z: number): Point => ({ x, y, z });
const scaled = (color: Color, by: number) =>
  new THREE.Color(color).multiplyScalar(by);
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
/** Evenly spread from -reach to reach. */
const spread = (count: number, reach: number) =>
  range(count).map((i) =>
    count === 1 ? 0 : -reach + (2 * reach * i) / (count - 1),
  );

/** Curved steps under the rows, wall to wall, and the balcony with its front.
    `panel` is its colour and `trim` the line of light along it. */
function tiers(
  kit: Kit,
  layout: Layout,
  dims: Dims,
  tread: Color,
  riser: Color,
  finish: "carpet" | "matte",
  panel: Color,
  trim: Color,
) {
  const reach = dims.halfWidth;
  const slices = Math.max(12, Math.ceil(reach * 2.4));
  const strip = (
    near: (x: number) => Point,
    far: (x: number) => Point,
    color: Color,
    made: "carpet" | "matte" | "satin" | "glow" = finish,
  ) => {
    const points: number[] = [];
    for (let i = 0; i < slices; i++) {
      const x0 = -reach + (2 * reach * i) / slices;
      const x1 = -reach + (2 * reach * (i + 1)) / slices;
      const [a, b, c, d] = [near(x0), near(x1), far(x1), far(x0)];
      for (const q of [a, b, c, a, c, d]) points.push(q.x, q.y, q.z);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    shape.setAttribute(
      "uv",
      new THREE.Float32BufferAttribute((points.length / 3) * 2, 2),
    );
    shape.computeVertexNormals();
    kit.add(made, shape, color, { grain: made === finish ? 1.4 : undefined });
  };
  const arc = (radius: number, y: number) => (x: number) =>
    p(x, y, Math.sqrt(radius * radius - x * x) - layout.curve);
  const line = (y: number, z: number) => (x: number) => p(x, y, z);
  const { floor, balcony } = layout;
  const rows = (
    steps: Step[],
    front: (x: number) => Point,
    back: (x: number) => Point,
  ) =>
    steps.forEach(({ y, radius }, row) => {
      const start = radius - 0.52;
      strip(
        row === steps.length - 1 ? back : arc(start + rowDepth, y),
        row ? arc(start, y) : front,
        tread,
      );
      if (row) strip(arc(start, y), arc(start, steps[row - 1].y), riser);
    });
  const top = floor.at(-1)!.y;
  rows(
    floor,
    line(0, dims.stage.front - (dims.room === "cinema" ? 1 : 0.2)),
    balcony ? arc(balcony.wall, top) : line(top, dims.back),
  );
  if (!balcony) return;
  const { steps, front, wall, under, rail } = balcony;
  const inner = front + 0.12;
  rows(steps, arc(inner, steps[0].y), line(layout.top, dims.back));
  // The wall and the ceiling behind the last row of the floor.
  strip(arc(wall, under), arc(wall, top), riser, "matte");
  strip(arc(front, under), arc(wall, under), riser, "matte");
  // The front: a panel with a line of light below it, and a rounded top.
  strip(arc(front, rail), arc(front, under), panel, "satin");
  strip(arc(inner, rail), arc(front, rail), scaled(panel, 1.4), "satin");
  strip(arc(inner, steps[0].y), arc(inner, rail), riser, "matte");
  strip(
    arc(front - 0.015, under + 0.1),
    arc(front - 0.015, under + 0.055),
    trim,
    "glow",
  );
}
/** Every step that somebody can stand on. */
const stepsOf = ({ floor, balcony }: Layout) => [
  floor,
  ...(balcony ? [balcony.steps] : []),
];
/** Small lights on the risers, along the aisles. */
function stepLights(kit: Kit, layout: Layout, color: Color) {
  const shine = new THREE.Color(color);
  for (const steps of stepsOf(layout))
    steps.slice(1).forEach(({ y, radius: middle, walks }, index) => {
      const radius = middle - 0.53;
      walks.forEach((at, place) => {
        const angle = at / middle;
        const x = Math.sin(angle) * radius;
        const z = Math.cos(angle) * radius - layout.curve;
        const width = place && place < walks.length - 1 ? 0.6 : 0.42;
        kit.box("glow", [width, 0.025, 0.02], [x, y - 0.05, z], color, {
          turn: [0, angle, 0],
        });
        const pool = new THREE.PlaneGeometry(width * 2.2, 0.8, 8, 4);
        kit.add(
          "wash",
          pool,
          (q) => {
            const along = Math.max(0, 1 - (z - q.z) / 0.8);
            const across = Math.max(0, 1 - Math.abs(q.x - x) / (width * 1.1));
            return shine.clone().multiplyScalar(0.3 * along * along * across);
          },
          {
            at: [x, steps[index].y + 0.015, z - 0.38],
            turn: [-Math.PI / 2, 0, 0],
          },
        );
      });
    });
}
type Side = "left" | "right" | "back" | "front";
/** A wall seen from inside only, so a camera above or behind looks through. */
function wall(
  kit: Kit,
  dims: Dims,
  side: Side,
  color: (point: THREE.Vector3) => THREE.Color,
  finish: "matte" | "brick" = "matte",
  height = dims.height,
) {
  const { halfWidth, front, back } = dims;
  const long = side === "left" || side === "right";
  const width = long ? back - front : halfWidth * 2;
  const shape = new THREE.PlaneGeometry(width, height, Math.ceil(width / 2), 6);
  const turn = { left: 1, right: -1, back: 2, front: 0 }[side] * (Math.PI / 2);
  const middle = (front + back) / 2;
  const at: Record<Side, [number, number, number]> = {
    left: [-halfWidth, height / 2, middle],
    right: [halfWidth, height / 2, middle],
    back: [0, height / 2, back],
    front: [0, height / 2, front],
  };
  kit.add(finish, shape, color, {
    at: at[side],
    turn: [0, turn, 0],
    grain: finish === "brick" ? 0.62 : undefined,
  });
}
/** Lighter near the floor, dark towards the ceiling. */
const shaded = (color: Color, height: number, low = 1, high = 0.45) => {
  const base = new THREE.Color(color);
  return (q: THREE.Vector3) =>
    base.clone().multiplyScalar(low + (high - low) * Math.min(1, q.y / height));
};
function ceiling(kit: Kit, dims: Dims, color: Color) {
  const depth = dims.back - dims.front;
  kit.add(
    "matte",
    new THREE.PlaneGeometry(dims.halfWidth * 2, depth),
    color,
    {
      at: [0, dims.height, (dims.back + dims.front) / 2],
      turn: [Math.PI / 2, 0, 0],
    },
    "overhead",
  );
}
/** Light that climbs a side wall from `y` and fades. A lamp on the wall also
    throws a little `below` itself. */
function uplight(
  kit: Kit,
  dims: Dims,
  side: -1 | 1,
  z: number,
  y: number,
  width: number,
  height: number,
  color: Color,
  strength: number,
  below = 0,
) {
  const base = new THREE.Color(color);
  kit.add(
    "wash",
    new THREE.PlaneGeometry(width, height + below, 10, below ? 18 : 12),
    (q) => {
      const up = (q.y - y) / (q.y < y ? -below : height);
      const across = Math.abs(q.z - z) / (width / 2);
      return base
        .clone()
        .multiplyScalar(
          strength *
            Math.max(0, 1 - up) ** 2 *
            Math.max(0, 1 - across * across) ** 1.5,
        );
    },
    {
      at: [side * (dims.halfWidth - 0.03), y + (height - below) / 2, z],
      turn: [0, (-side * Math.PI) / 2, 0],
    },
  );
}
/** The same light on the wall behind the last row. */
function backlight(
  kit: Kit,
  dims: Dims,
  x: number,
  y: number,
  width: number,
  height: number,
  color: Color,
  strength: number,
) {
  const base = new THREE.Color(color);
  kit.add(
    "wash",
    new THREE.PlaneGeometry(width, height, 10, 12),
    (q) => {
      const up = (q.y - y) / height;
      const across = Math.abs(q.x - x) / (width / 2);
      return base
        .clone()
        .multiplyScalar(
          strength * (1 - up) ** 2 * Math.max(0, 1 - across * across) ** 1.5,
        );
    },
    { at: [x, y + height / 2, dims.back - 0.03], turn: [0, Math.PI, 0] },
  );
}
/** A square lattice beam from one side to the other. */
function truss(kit: Kit, half: number, y: number, z: number, color: Color) {
  const s = 0.15;
  for (const [dy, dz] of [
    [-s, -s],
    [-s, s],
    [s, -s],
    [s, s],
  ])
    kit.tube(
      "metal",
      [-half, y + dy, z + dz],
      [half, y + dy, z + dz],
      0.024,
      color,
      5,
      "overhead",
    );
  const bays = Math.max(4, Math.round((half * 2) / 0.55));
  for (let i = 0; i < bays; i++) {
    const x0 = -half + (2 * half * i) / bays;
    const x1 = -half + (2 * half * (i + 1)) / bays;
    const up = i % 2 ? s : -s;
    for (const dz of [-s, s])
      kit.tube(
        "metal",
        [x0, y - up, z + dz],
        [x1, y + up, z + dz],
        0.013,
        color,
        4,
        "overhead",
      );
    for (const dy of [-s, s])
      kit.tube(
        "metal",
        [x0, y + dy, z - up],
        [x1, y + dy, z + up],
        0.013,
        color,
        4,
        "overhead",
      );
  }
}
/** A lamp housing hanging at `from`, turned towards `to`. */
function lampHead(kit: Kit, from: Point, to: Point, size: number, glow: Color) {
  const along = new THREE.Vector3(
    to.x - from.x,
    to.y - from.y,
    to.z - from.z,
  ).normalize();
  const start = new THREE.Vector3(from.x, from.y, from.z);
  const end = start.clone().addScaledVector(along, size * 1.5);
  kit.tube(
    "satin",
    start
      .clone()
      .addScaledVector(along, -size * 0.5)
      .toArray(),
    end.toArray(),
    size * 0.5,
    "#0c1110",
    10,
    "overhead",
  );
  const lens = end.clone().addScaledVector(along, 0.012);
  kit.tube(
    "glow",
    end.toArray(),
    lens.toArray(),
    size * 0.42,
    glow,
    12,
    "overhead",
  );
  return p(lens.x, lens.y, lens.z);
}
/** Hanging cloth with folds. */
function drape(
  kit: Kit,
  from: [number, number],
  to: [number, number],
  bottom: number,
  top: number,
  color: Color,
  folds = 3.2,
) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const steps = Math.max(8, Math.ceil(length * folds * 5));
  const shape = new THREE.PlaneGeometry(length, top - bottom, steps, 1);
  const position = shape.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const s = position.getX(i);
    position.setZ(
      i,
      0.09 * Math.sin(s * folds * Math.PI * 2) +
        0.03 * Math.sin(s * folds * 7.3),
    );
  }
  shape.computeVertexNormals();
  const base = new THREE.Color(color);
  kit.add(
    "matte",
    shape,
    (q) =>
      base
        .clone()
        .multiplyScalar(0.62 + 0.5 * (1 - (q.y - bottom) / (top - bottom))),
    {
      at: [(from[0] + to[0]) / 2, (top + bottom) / 2, (from[1] + to[1]) / 2],
      turn: [0, -Math.atan2(to[1] - from[1], to[0] - from[0]), 0],
    },
  );
}
function micStand(kit: Kit, x: number, floor: number, z: number) {
  const dark = "#20282a";
  kit.add("satin", new THREE.CylinderGeometry(0.15, 0.16, 0.025, 18), dark, {
    at: [x, floor + 0.0125, z],
  });
  kit.tube("metal", [x, floor, z], [x, floor + 1.42, z], 0.012, "#9aa5a3", 7);
  kit.tube(
    "satin",
    [x, floor + 1.4, z],
    [x, floor + 1.53, z + 0.05],
    0.02,
    dark,
    8,
  );
  kit.add("metal", new THREE.SphereGeometry(0.035, 10, 8), "#aeb8b6", {
    at: [x, floor + 1.555, z + 0.06],
  });
}
function stageBlock(
  kit: Kit,
  dims: Dims,
  top: Color,
  skirt: Color,
  trim: Color,
) {
  const { half, height, front, back } = dims.stage;
  const middle = (front + back) / 2;
  kit.box(
    "matte",
    [half * 2, height - 0.05, front - back],
    [0, (height - 0.05) / 2, middle],
    skirt,
  );
  kit.box(
    "wood",
    [half * 2 + 0.06, 0.05, front - back + 0.06],
    [0, height - 0.025, middle],
    top,
    { grain: 0.55 },
  );
  kit.box(
    "glow",
    [half * 2, 0.022, 0.012],
    [0, height - 0.085, front + 0.01],
    trim,
  );
}
function sideSteps(kit: Kit, dims: Dims, color: Color) {
  const { half, height, front } = dims.stage;
  const count = Math.max(2, Math.round(height / 0.25));
  const width = Math.min(0.9, dims.halfWidth - half - 0.05);
  if (width < 0.5) return;
  for (const side of [-1, 1])
    for (let i = 0; i < count; i++) {
      const h = (height * (i + 1)) / (count + 1);
      kit.box(
        "matte",
        [width, h, 0.28],
        [side * (half + width / 2 + 0.02), h / 2, front - 0.15 - i * 0.28],
        color,
      );
    }
}

function concert(
  kit: Kit,
  layout: Layout,
  dims: Dims,
  accent: string,
): RoomLight {
  const { stage, halfWidth: hw, height, rig, screen } = dims;
  const size = Math.min(1, Math.max(0.55, hw / 8.5));
  tiers(
    kit,
    layout,
    dims,
    "#2b3633",
    "#1b2422",
    "carpet",
    "#2a3532",
    scaled(accent, 1.6),
  );
  stepLights(kit, layout, "#ffcf8a");
  for (const side of ["left", "right", "back"] as const)
    wall(kit, dims, side, shaded("#26322f", height));
  wall(kit, dims, "front", shaded("#0d1312", height));
  const bays = Math.max(4, Math.round((dims.back - stage.front) / 1.9));
  for (let i = 0; i <= bays; i++) {
    const z = stage.front + ((dims.back - stage.front) * i) / bays;
    for (const side of [-1, 1] as const) {
      kit.box(
        "matte",
        [0.34, height - 0.5, 0.13],
        [side * (hw - 0.17), height / 2, z],
        "#1d2826",
      );
      if (i < bays) {
        const middle = z + (dims.back - stage.front) / bays / 2;
        const y = floorAt(layout, side * hw, middle);
        uplight(
          kit,
          dims,
          side,
          middle,
          y,
          1.7,
          Math.min(4.2, height - y - 0.4),
          accent,
          0.5,
        );
        kit.box(
          "glow",
          [0.05, 0.05, 0.5],
          [side * (hw - 0.08), y + 0.05, middle],
          scaled(accent, 1.5),
        );
      }
    }
  }
  for (const x of spread(3, hw * 0.6)) {
    const y = layout.top;
    backlight(
      kit,
      dims,
      x,
      y,
      hw * 0.55,
      Math.min(4, height - y - 0.4),
      accent,
      0.34,
    );
  }
  stageBlock(kit, dims, "#5d4a3a", "#0d1211", scaled(accent, 1.6));
  sideSteps(kit, dims, "#18201e");
  // The picture's frame.
  kit.box(
    "satin",
    [screen.width + 0.24, screen.height + 0.24, 0.14],
    [0, screen.y, screen.z - 0.09],
    "#0a0e0d",
  );
  // Band gear, with nobody pretending to play it.
  const y = stage.height;
  const riser = stage.back + 1.15 * size + 0.35;
  kit.box(
    "matte",
    [2.3 * size, 0.24, 1.6 * size],
    [0, y + 0.12, riser],
    "#141a19",
  );
  const drum = (
    r: number,
    h: number,
    at: [number, number, number],
    turn: [number, number, number],
    color: Color,
  ) => {
    kit.add(
      "satin",
      new THREE.CylinderGeometry(r * size, r * size, h * size, 20),
      color,
      { at, turn },
    );
    kit.add(
      "satin",
      new THREE.CylinderGeometry(
        r * size * 0.94,
        r * size * 0.94,
        h * size + 0.012,
        20,
      ),
      "#d8dcd6",
      { at, turn },
    );
  };
  const shell = scaled(accent, 0.55);
  const d = y + 0.24;
  drum(
    0.29,
    0.42,
    [0, d + 0.3 * size, riser + 0.18 * size],
    [Math.PI / 2, 0, 0],
    shell,
  );
  drum(
    0.16,
    0.2,
    [-0.19 * size, d + 0.72 * size, riser + 0.1 * size],
    [0.3, 0, 0.1],
    shell,
  );
  drum(
    0.16,
    0.2,
    [0.19 * size, d + 0.72 * size, riser + 0.1 * size],
    [0.3, 0, -0.1],
    shell,
  );
  drum(
    0.21,
    0.36,
    [0.6 * size, d + 0.3 * size, riser - 0.05],
    [0, 0, 0],
    shell,
  );
  drum(0.19, 0.14, [-0.56 * size, d + 0.52 * size, riser], [0.08, 0, 0], shell);
  for (const [x, h] of [
    [-0.72, 1.02],
    [0.72, 1.1],
  ]) {
    kit.tube(
      "metal",
      [x * size, d, riser + 0.05],
      [x * size, d + h * size, riser + 0.05],
      0.011,
      "#8d9896",
      6,
    );
    kit.add(
      "metal",
      new THREE.CylinderGeometry(0.25 * size, 0.25 * size, 0.012, 24),
      "#d9a441",
      { at: [x * size, d + h * size, riser + 0.05], turn: [0.2, 0, x * 0.2] },
    );
  }
  for (const side of [-1, 1]) {
    const x = side * Math.min(stage.half - 0.7, 2.3 * size + 0.5);
    kit.box(
      "matte",
      [0.72 * size, 0.62 * size, 0.36],
      [x, y + 0.31 * size, riser],
      "#171c1b",
    );
    kit.box(
      "satin",
      [0.72 * size, 0.24 * size, 0.34],
      [x, y + 0.75 * size, riser],
      "#23302c",
    );
    kit.box(
      "glow",
      [0.03, 0.03, 0.01],
      [x + 0.26 * size, y + 0.75 * size, riser + 0.18],
      "#ff5a3c",
    );
    // Floor monitors at the front edge.
    kit.box(
      "matte",
      [0.6 * size, 0.34 * size, 0.42 * size],
      [side * stage.half * 0.38, y + 0.13 * size, stage.front - 0.45],
      "#0f1413",
      { turn: [-0.6, 0, 0] },
    );
  }
  kit.box(
    "matte",
    [0.6 * size, 0.34 * size, 0.42 * size],
    [0, y + 0.13 * size, stage.front - 0.42],
    "#0f1413",
    { turn: [-0.6, 0, 0] },
  );
  micStand(kit, 0, y, stage.front - 1.35);
  micStand(kit, -stage.half * 0.42, y, stage.front - 1.6);
  micStand(kit, stage.half * 0.42, y, stage.front - 1.6);
  // Hanging speakers, each cabinet tilted a little more than the last.
  const boxes = Math.round(4 + size * 3);
  for (const side of [-1, 1]) {
    let [h, z] = [rig - 0.5, stage.front + 0.35];
    for (let i = 0; i < boxes; i++) {
      const tilt = i * 0.075;
      const w = 0.78 * size;
      const x = side * (hw - w / 2 - 0.4);
      kit.box("matte", [w, 0.24 * size, 0.42 * size], [x, h, z], "#0b0f0e", {
        turn: [tilt, 0, 0],
      });
      kit.box(
        "satin",
        [w * 0.94, 0.18 * size, 0.01],
        [x, h - Math.sin(tilt) * 0.2 * size, z + 0.215 * size * Math.cos(tilt)],
        "#1c2523",
        { turn: [tilt, 0, 0] },
      );
      h -= 0.255 * size * Math.cos(tilt);
      z -= 0.255 * size * Math.sin(tilt) * 0.6;
    }
    kit.box(
      "matte",
      [1 * size, 0.62 * size, 0.7 * size],
      [side * (stage.half - 0.1), 0.31 * size, stage.front + 0.55],
      "#0b0f0e",
    );
  }
  const reach = stage.half + 0.1;
  truss(kit, reach, rig, stage.front + 1, "#8b9896");
  truss(kit, reach, rig, stage.back + 0.75, "#8b9896");
  for (const x of [-reach * 0.7, reach * 0.7])
    for (const z of [stage.front + 1, stage.back + 0.75])
      kit.tube(
        "metal",
        [x, rig, z],
        [x, height + 1.5, z],
        0.012,
        "#5d6967",
        4,
        "overhead",
      );
  const lamps: Lamp[] = [];
  const beams: Beam[] = [];
  const count = Math.max(4, Math.round(reach * 0.95));
  spread(count, reach - 0.4).forEach((x) => {
    const at = lampHead(
      kit,
      p(x, rig - 0.35, stage.front + 1),
      p(x * 0.5, y + 1, stage.back + 1.5),
      0.2,
      scaled("#ffe2b8", 2.2),
    );
    lamps.push({ at, color: "#ffd9a0", size: 0.45 });
  });
  spread(count % 2 ? count : count + 1, reach - 0.3).forEach((x, i) => {
    const color = i % 2 ? "#fff1dc" : accent;
    const to = p(
      x * 1.25 + (i % 2 ? 0.7 : -0.4) * Math.sign(x || 1),
      y - 1,
      stage.front + 1.8,
    );
    const at = lampHead(
      kit,
      p(x, rig - 0.35, stage.back + 0.75),
      to,
      0.17,
      scaled(color, 2.4),
    );
    lamps.push({ at, color, size: 0.55 });
    beams.push({
      from: at,
      to,
      radius: 0.62,
      color,
      strength: i % 2 ? 0.16 : 0.34,
    });
  });
  const reachUp = rig - y;
  const middle = (stage.front + stage.back) / 2;
  return {
    key: {
      from: p(hw * 0.2, rig - 0.2, stage.front + 3.4),
      to: p(0, y, stage.front - 1.4),
      color: "#ffe0b5",
      power: 34 * reachUp * reachUp,
      angle: 0.62,
    },
    more: [
      {
        from: p(-stage.half * 0.8, rig - 0.4, stage.back + 1),
        to: p(0.4, y, middle),
        color: accent,
        power: 26 * reachUp * reachUp,
        // Narrow enough to leave the front rows out.
        angle: 0.42,
      },
      {
        from: p(stage.half * 0.8, rig - 0.4, stage.back + 1),
        to: p(-0.4, y, middle),
        color: accent,
        power: 26 * reachUp * reachUp,
        // Narrow enough to leave the front rows out.
        angle: 0.42,
      },
    ],
    beams,
    lamps,
    house: { sky: "#c4d8d4", ground: "#4a4640", power: 3.6 },
    down: 0.13,
    background: "#050908",
    spill: 9 * Math.sqrt(screen.width * screen.height),
  };
}

function cinema(kit: Kit, layout: Layout, dims: Dims): RoomLight {
  const { halfWidth: hw, height, screen, front, back } = dims;
  tiers(
    kit,
    layout,
    dims,
    "#3a2529",
    "#221518",
    "carpet",
    "#5a2430",
    scaled("#ffb978", 1.35),
  );
  stepLights(kit, layout, "#ffb46a");
  for (const side of ["left", "right", "back"] as const)
    wall(kit, dims, side, shaded("#231c22", height, 1, 0.6));
  wall(kit, dims, "front", shaded("#070606", height));
  ceiling(kit, dims, "#0e0b0f");
  const side = (screen.width / 2 + 0.12) as number;
  const face = screen.z - 0.05;
  const [low, high] = [
    screen.y - screen.height / 2,
    screen.y + screen.height / 2,
  ];
  // Masking around the picture, then curtains out to the walls.
  kit.box(
    "matte",
    [hw * 2, low, 0.3],
    [0, low / 2 - 0.06, screen.z - 0.2],
    "#0b090a",
  );
  kit.box(
    "matte",
    [0.14, screen.height + 0.3, 0.1],
    [-side, screen.y, face],
    "#050505",
  );
  kit.box(
    "matte",
    [0.14, screen.height + 0.3, 0.1],
    [side, screen.y, face],
    "#050505",
  );
  kit.box(
    "matte",
    [side * 2 + 0.14, 0.14, 0.1],
    [0, high + 0.12, face],
    "#050505",
  );
  const cloth = "#8a1f2d";
  drape(
    kit,
    [-hw, screen.z + 0.2],
    [-side + 0.05, screen.z + 0.12],
    0.05,
    height,
    cloth,
  );
  drape(
    kit,
    [side - 0.05, screen.z + 0.12],
    [hw, screen.z + 0.2],
    0.05,
    height,
    cloth,
  );
  drape(
    kit,
    [-hw, screen.z + 0.3],
    [hw, screen.z + 0.3],
    high + 0.12,
    height,
    "#701825",
    2.4,
  );
  const bays = Math.max(3, Math.round((back - front - 1.6) / 2.2));
  const pace = (back - front - 1.6) / bays;
  for (let i = 0; i < bays; i++) {
    const z = front + 1.6 + pace * (i + 0.5);
    for (const wing of [-1, 1] as const) {
      const y = floorAt(layout, wing * hw, z) + 0.5;
      const tall = Math.min(3.1, height - y - 0.5);
      kit.box(
        "matte",
        [0.12, tall, pace - 0.5],
        [wing * (hw - 0.09), y + tall / 2, z],
        i % 2 ? "#3b2a33" : "#49303a",
      );
      kit.box(
        "glow",
        [0.03, tall * 0.9, 0.04],
        [wing * (hw - 0.05), y + tall / 2, z + pace / 2],
        scaled("#ffb978", 1.35),
      );
      uplight(
        kit,
        dims,
        wing,
        z + pace / 2,
        y,
        1.3,
        tall * 1.1,
        "#ff9a4d",
        0.34,
      );
    }
  }
  // Tiny lights in the ceiling, where a big cinema has them.
  const stars = Math.min(150, Math.round(hw * (back - front) * 0.9));
  for (let i = 0; i < stars; i++) {
    const x = (((i * 0.754877) % 1) * 2 - 1) * (hw - 0.5);
    const z = front + 1.5 + ((i * 0.56984) % 1) * (back - front - 2);
    const s = 0.018 + ((i * 7) % 5) * 0.004;
    kit.box(
      "glow",
      [s, 0.004, s],
      [x, height - 0.01, z],
      scaled("#cfe0ff", 1.1),
      { layer: "overhead" },
    );
  }
  const booth = p(0, Math.min(height - 0.6, layout.top + 2.7), back - 0.05);
  kit.box("satin", [0.9, 0.45, 0.06], [0, booth.y, booth.z], "#08080a");
  kit.box(
    "glow",
    [0.2, 0.14, 0.02],
    [0.12, booth.y, booth.z - 0.04],
    scaled("#dbe8ff", 2.4),
  );
  return {
    key: {
      from: p(0, height - 0.4, screen.z + 5),
      to: p(0, screen.y - 1, screen.z),
      color: "#ffd2ae",
      power: 60,
      angle: 0.95,
    },
    more: [],
    beams: [
      {
        from: p(0.12, booth.y, booth.z - 0.1),
        to: p(0, screen.y, screen.z),
        radius: screen.height * 0.55,
        color: "#c9d8f0",
        strength: 0.035,
      },
    ],
    lamps: [
      { at: p(0.12, booth.y, booth.z - 0.1), color: "#dbe8ff", size: 0.5 },
    ],
    house: { sky: "#ecd2c2", ground: "#57424a", power: 3.3 },
    down: 0.1,
    background: "#050406",
    spill: 22 * Math.sqrt(screen.width * screen.height),
  };
}

function comedy(kit: Kit, layout: Layout, dims: Dims): RoomLight {
  const { stage, halfWidth: hw, height, screen, rig, back } = dims;
  tiers(
    kit,
    layout,
    dims,
    "#3a2c25",
    "#241b17",
    "carpet",
    "#5b3a26",
    scaled("#ff9b45", 1.3),
  );
  stepLights(kit, layout, "#ffb15c");
  wall(kit, dims, "front", shaded("#d8c8bd", height, 1, 0.6), "brick");
  for (const side of ["left", "right", "back"] as const)
    wall(kit, dims, side, (q) =>
      new THREE.Color("#4a2e2a").multiplyScalar(
        1 - 0.5 * Math.min(1, q.y / height),
      ),
    );
  ceiling(kit, dims, "#120d0c");
  stageBlock(kit, dims, "#9a6b45", "#2a1c16", scaled("#ff9b45", 1.3));
  const y = stage.height;
  const mic = stage.front - (stage.front - stage.back) * 0.42;
  micStand(kit, 0, y, mic);
  // Stool with a glass of water.
  const stool = 0.62;
  kit.add("wood", new THREE.CylinderGeometry(0.17, 0.17, 0.04, 18), "#7a5236", {
    at: [stool, y + 0.72, mic - 0.2],
  });
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    kit.tube(
      "satin",
      [stool + dx * 0.16, y, mic - 0.2 + dz * 0.16],
      [stool + dx * 0.1, y + 0.71, mic - 0.2 + dz * 0.1],
      0.014,
      "#3c2a1e",
      6,
    );
  kit.add(
    "metal",
    new THREE.CylinderGeometry(0.03, 0.026, 0.11, 12),
    "#dfeaf0",
    { at: [stool + 0.05, y + 0.795, mic - 0.2] },
  );
  // The poster in a lit frame on the bricks.
  kit.box(
    "satin",
    [screen.width + 0.14, screen.height + 0.14, 0.05],
    [0, screen.y, screen.z - 0.05],
    "#1d1512",
  );
  const curtain = "#7d2320";
  const wing = dims.front + 0.35;
  drape(
    kit,
    [-hw, wing],
    [-Math.max(stage.half + 0.25, hw - 1.7), wing],
    0.03,
    height,
    curtain,
    2.6,
  );
  drape(
    kit,
    [Math.max(stage.half + 0.25, hw - 1.7), wing],
    [hw, wing],
    0.03,
    height,
    curtain,
    2.6,
  );
  // Panelling below, wall lamps above.
  const bays = Math.max(3, Math.round((back - stage.front) / 2.3));
  const pace = (back - stage.front) / bays;
  for (let i = 0; i < bays; i++) {
    const z = stage.front + pace * (i + 0.5);
    for (const side of [-1, 1] as const) {
      const floor = floorAt(layout, side * hw, z);
      kit.box(
        "wood",
        [0.06, 1.05, pace - 0.12],
        [side * (hw - 0.03), floor + 0.55, z],
        "#5b3a26",
        { grain: 0.8 },
      );
      const lamp = Math.min(height - 0.6, floor + 1.95);
      kit.add(
        "glow",
        new THREE.CylinderGeometry(0.05, 0.085, 0.17, 10),
        scaled("#ffb765", 1.7),
        { at: [side * (hw - 0.14), lamp, z] },
      );
      uplight(
        kit,
        dims,
        side,
        z,
        lamp - 0.1,
        1.9,
        Math.min(1.9, height - lamp),
        "#ff9440",
        0.5,
        0.6,
      );
    }
  }
  // Bulbs on sagging strings across the room.
  const strings = Math.max(2, Math.round((back - 4) / 2.6));
  const lamps: Lamp[] = [];
  for (let line = 0; line < strings; line++) {
    const z = 3.6 + ((back - 4.8) * line) / Math.max(1, strings - 1);
    const bulbs = Math.round(hw * 1.7);
    let before: [number, number, number] | null = null;
    range(bulbs + 1).forEach((i) => {
      const x = -hw + (2 * hw * i) / bulbs;
      const h = height - 0.12 - 0.42 * (1 - (x / hw) ** 2);
      if (before)
        kit.tube("satin", before, [x, h, z], 0.008, "#0a0706", 4, "overhead");
      before = [x, h, z];
      if (i && i < bulbs) {
        kit.add(
          "glow",
          new THREE.SphereGeometry(0.042, 8, 6),
          scaled("#ffc27a", 1.9),
          { at: [x, h - 0.075, z] },
          "overhead",
        );
        lamps.push({ at: p(x, h - 0.075, z), color: "#ff9f45", size: 0.3 });
      }
    });
  }
  const from = p(0.5, rig, stage.front + 2.6);
  const at = lampHead(
    kit,
    from,
    p(0, y + 0.6, mic),
    0.24,
    scaled("#fff0d6", 2.6),
  );
  lamps.push({ at, color: "#ffe6bd", size: 0.8 });
  const reach = Math.hypot(rig - y, 3);
  return {
    key: {
      from,
      to: p(0, y + 0.3, mic),
      color: "#ffe9c9",
      power: 62 * reach * reach,
      angle: 0.26,
    },
    more: [
      {
        from: p(-hw * 0.5, rig, stage.front + 2),
        to: p(0, y + 1.2, dims.front),
        color: "#ffb27d",
        power: 5 * reach * reach,
        angle: 0.8,
      },
    ],
    beams: [
      {
        from: at,
        to: p(0, y, mic),
        radius: 0.95,
        color: "#ffe3b3",
        strength: 0.3,
      },
    ],
    lamps,
    house: { sky: "#f2d4b6", ground: "#5a4234", power: 2.9 },
    down: 0.2,
    background: "#070504",
    spill: 4.5 * Math.sqrt(screen.width * screen.height),
  };
}

function sports(
  kit: Kit,
  layout: Layout,
  dims: Dims,
  accent: string,
): RoomLight {
  const { stage, halfWidth: hw, back, screen } = dims;
  tiers(
    kit,
    layout,
    { ...dims, stage: { ...stage, front: 3.6 } },
    "#6b7472",
    "#515a59",
    "matte",
    "#5f6b68",
    scaled(accent, 1.4),
  );
  stepLights(kit, layout, "#fff0cf");
  const far = stage.back;
  const [wide, deep] = [stage.half * 2, stage.front - far];
  // Ground around the pitch.
  kit.add("carpet", new THREE.PlaneGeometry(150, 150), "#1e2f28", {
    at: [0, -0.03, 10],
    turn: [-Math.PI / 2, 0, 0],
    grain: 0.5,
  });
  kit.add("matte", new THREE.PlaneGeometry(wide + 8, 6.8), "#3a4442", {
    at: [0, -0.012, 0.4],
    turn: [-Math.PI / 2, 0, 0],
  });
  // The stand's sides and back.
  const { top, balcony, curve } = layout;
  for (const side of [-1, 1])
    for (const steps of stepsOf(layout)) {
      const upper = steps !== layout.floor;
      const ends = (radius: number) => radius - 0.5 - curve;
      const last = upper || !balcony ? back : balcony.wall - curve;
      steps.forEach(({ y, radius }, row) => {
        const z = upper && !row ? balcony!.front - curve : ends(radius);
        const end = steps[row + 1] ? ends(steps[row + 1].radius) : last;
        const tall = upper && !row ? balcony!.rail - 0.12 : y;
        const low = upper && !row ? balcony!.under : 0;
        kit.box(
          "matte",
          [0.16, tall + 0.12 - low, end - z],
          [side * (hw + 0.08), (tall + 0.12 + low) / 2, (z + end) / 2],
          "#59625f",
        );
      });
      const from = ends(steps[0].radius);
      kit.tube(
        "metal",
        [side * (hw + 0.08), steps[0].y + 1, from],
        [side * (hw + 0.08), steps.at(-1)!.y + 1, last - 0.6],
        0.028,
        "#a7b3b0",
        7,
      );
      steps.forEach(({ y, radius }, row) => {
        const z = ends(radius) + 0.1;
        if (row % 2 === 0)
          kit.tube(
            "metal",
            [side * (hw + 0.08), y, z],
            [side * (hw + 0.08), y + 0.98, z],
            0.02,
            "#a7b3b0",
            6,
          );
      });
    }
  kit.box(
    "matte",
    [hw * 2 + 0.32, top + 1.05, 0.16],
    [0, (top + 1.05) / 2, back + 0.08],
    "#4c5553",
  );
  // A rail before the first row, below every line of sight.
  kit.tube("metal", [-hw, 0.86, 3.7], [hw, 0.86, 3.7], 0.026, "#b4c0bd", 7);
  kit.tube("metal", [-hw, 0.46, 3.7], [hw, 0.46, 3.7], 0.018, "#b4c0bd", 6);
  spread(Math.max(3, Math.round(hw)), hw).forEach((x) =>
    kit.tube("metal", [x, 0, 3.7], [x, 0.86, 3.7], 0.02, "#b4c0bd", 6),
  );
  // Boards around the far side, plain colours and no invented sponsors.
  const boards = Math.round(wide / 3);
  range(boards).forEach((i) => {
    const x = -stage.half + (wide * (i + 0.5)) / boards;
    kit.box(
      "satin",
      [wide / boards - 0.08, 0.85, 0.08],
      [x, 0.43, far - 1.3],
      i % 3 ? "#1c4a42" : scaled(accent, 0.62),
    );
  });
  for (const side of [-1, 1])
    range(Math.round(deep / 3)).forEach((i) => {
      const z = stage.front - (deep * (i + 0.5)) / Math.round(deep / 3);
      kit.box(
        "satin",
        [0.08, 0.85, deep / Math.round(deep / 3) - 0.08],
        [side * (stage.half + 1.3), 0.43, z],
        i % 3 ? "#1c4a42" : scaled(accent, 0.62),
      );
    });
  // Goals at both ends.
  for (const side of [-1, 1]) {
    const x = side * (stage.half - (34 / 1024) * wide);
    const z = (stage.front + far) / 2;
    const out = x + side * 1;
    for (const dz of [-1.5, 1.5]) {
      kit.tube("satin", [x, 0, z + dz], [x, 2, z + dz], 0.05, "#f2f6f4", 8);
      kit.tube("satin", [x, 2, z + dz], [out, 0, z + dz], 0.022, "#c9d2cf", 6);
    }
    kit.tube("satin", [x, 2, z - 1.5], [x, 2, z + 1.5], 0.05, "#f2f6f4", 8);
    for (let i = 1; i < 12; i++)
      kit.tube(
        "satin",
        [x, 2, z - 1.5 + i * 0.25],
        [out, 0, z - 1.5 + i * 0.25],
        0.006,
        "#c9d2cf",
        3,
      );
    for (let i = 1; i < 8; i++)
      kit.tube(
        "satin",
        [x + (out - x) * (i / 8), 2 - i / 4, z - 1.5],
        [x + (out - x) * (i / 8), 2 - i / 4, z + 1.5],
        0.006,
        "#c9d2cf",
        3,
      );
  }
  kit.add("satin", new THREE.IcosahedronGeometry(0.13, 2), "#f4f6f5", {
    at: [0, 0.13, (stage.front + far) / 2],
  });
  // The scoreboard that carries the poster.
  kit.box(
    "satin",
    [screen.width + 0.5, screen.height + 0.5, 0.4],
    [0, screen.y, screen.z - 0.24],
    "#0d1413",
  );
  for (const x of [-screen.width * 0.32, screen.width * 0.32])
    kit.box(
      "metal",
      [0.26, screen.y, 0.26],
      [x, screen.y / 2, screen.z - 0.3],
      "#4c5856",
    );
  // Trees behind, only shapes against the sky.
  range(100).forEach((i) => {
    const r = 1.7 + ((i * 37) % 10) * 0.16;
    const x = -52 + (i % 50) * 2.12;
    // The second half stands behind the seats, for the view from the pitch.
    const z =
      i < 50
        ? screen.z - 5 - ((i * 7) % 4)
        : Math.max(back + 9, 26) + ((i * 7) % 4);
    kit.add(
      "matte",
      new THREE.IcosahedronGeometry(r, 1),
      i % 2 ? "#16241d" : "#1a2a21",
      {
        at: [x, r * 0.75 + ((i * 13) % 5) * 0.15, z],
      },
    );
  });
  const lamps: Lamp[] = [];
  const beams: Beam[] = [];
  const tall = Math.max(9.5, dims.height * 0.95);
  for (const [sx, z] of [
    [-1, far - 2.4],
    [1, far - 2.4],
    [-1, stage.front + 0.8],
    [1, stage.front + 0.8],
  ]) {
    const x = sx * (stage.half + 2.6);
    kit.tube("metal", [x, 0, z], [x, tall, z], 0.13, "#77837f", 8);
    const facing = Math.atan2(-x, (stage.front + far) / 2 - z);
    const head = new THREE.Matrix4()
      .makeRotationY(facing)
      .setPosition(x, tall, z);
    const put = (dx: number, dy: number, dz: number) => {
      const q = new THREE.Vector3(dx, dy, dz).applyMatrix4(head);
      return [q.x, q.y, q.z] as [number, number, number];
    };
    kit.box("satin", [2.3, 1.35, 0.14], put(0, 0.4, 0), "#26302d", {
      turn: [0, facing, 0],
    });
    for (const row of [0, 1])
      for (const column of [-1.5, -0.5, 0.5, 1.5]) {
        const at = put(column * 0.54, 0.08 + row * 0.62, 0.1);
        kit.box("glow", [0.42, 0.46, 0.04], at, scaled("#f3f8ff", 3), {
          turn: [0, facing, 0],
        });
      }
    const middle = put(0, 0.4, 0.3);
    lamps.push({ at: p(...middle), color: "#dbe9ff", size: 4.2 });
    beams.push({
      from: p(...middle),
      to: p(x * 0.2, 0, (stage.front + far) / 2),
      radius: 4.6,
      color: "#cfe0f5",
      strength: 0.05,
    });
  }
  const centre = (stage.front + far) / 2;
  return {
    key: {
      from: p(-stage.half * 0.7, 24, stage.front + 9),
      to: p(0, 0, centre),
      color: "#f2f6ff",
      power: 1500,
      angle: 0.72,
    },
    more: [
      {
        from: p(stage.half * 1.1, 20, far - 3),
        to: p(0, 0, centre + 4),
        color: "#dfeaff",
        power: 800,
        angle: 0.8,
      },
    ],
    beams,
    lamps,
    house: { sky: "#a9c4e8", ground: "#35443c", power: 1.5 },
    down: 0.4,
    background: "#0a1424",
    spill: 0,
  };
}

function auditorium(kit: Kit, layout: Layout, dims: Dims): RoomLight {
  const { stage, halfWidth: hw, height, screen, back, rig } = dims;
  tiers(
    kit,
    layout,
    dims,
    "#3a4348",
    "#242b2f",
    "carpet",
    "#6d4c36",
    scaled("#ffd9a0", 1.1),
  );
  stepLights(kit, layout, "#ffe0ae");
  for (const side of ["left", "right", "back"] as const)
    wall(kit, dims, side, shaded("#4a3c30", height, 1, 0.55));
  wall(kit, dims, "front", shaded("#1a1512", height));
  // Slats with a warm line of light behind the top edge.
  const slats = Math.round((back - stage.front) / 0.42);
  for (let i = 0; i < slats; i++) {
    const z = stage.front + 0.2 + i * 0.42;
    for (const side of [-1, 1]) {
      const floor = floorAt(layout, side * hw, z);
      const tall = Math.min(height - floor - 0.9, 4.4);
      kit.box(
        "satin",
        [0.09, tall, 0.2],
        [side * (hw - 0.07), floor + 0.25 + tall / 2, z],
        ["#6d4c36", "#78563f", "#624432"][(i * 5) % 3],
      );
    }
  }
  const bays = Math.max(3, Math.round((back - stage.front) / 2.4));
  const pace = (back - stage.front) / bays;
  range(bays).forEach((i) => {
    const z = stage.front + pace * (i + 0.5);
    for (const side of [-1, 1] as const)
      uplight(
        kit,
        dims,
        side,
        z,
        floorAt(layout, side * hw, z) + 0.2,
        2.2,
        2.6,
        "#ffc98a",
        0.3,
      );
  });
  stageBlock(kit, dims, "#b98a5c", "#2b211b", scaled("#ffd9a0", 1.1));
  sideSteps(kit, dims, "#3b2f27");
  const y = stage.height;
  // Proscenium: two pillars, a beam, and curtains drawn to the sides.
  const cloth = "#2d6a52";
  for (const side of [-1, 1])
    kit.box(
      "matte",
      [hw - stage.half + 0.1, height, 0.35],
      [side * ((hw + stage.half) / 2), height / 2, stage.front - 0.55],
      "#5a4636",
    );
  const arch = Math.min(height - 0.35, screen.y + screen.height / 2 + 0.85);
  kit.box(
    "matte",
    [hw * 2, height - arch, 0.35],
    [0, (height + arch) / 2, stage.front - 0.55],
    "#5a4636",
  );
  const drawn = Math.max(0.55, stage.half * 0.24);
  const line = stage.front - 0.95;
  drape(
    kit,
    [-stage.half - 0.05, line],
    [-stage.half + drawn, line],
    y,
    arch + 0.2,
    cloth,
    3.4,
  );
  drape(
    kit,
    [stage.half - drawn, line],
    [stage.half + 0.05, line],
    y,
    arch + 0.2,
    cloth,
    3.4,
  );
  drape(
    kit,
    [-stage.half, line + 0.12],
    [stage.half, line + 0.12],
    arch - 0.42,
    arch + 0.2,
    cloth,
    2.2,
  );
  drape(
    kit,
    [-stage.half, stage.back + 0.02],
    [stage.half, stage.back + 0.02],
    y,
    arch,
    "#1f1a18",
    2,
  );
  kit.box(
    "satin",
    [screen.width + 0.16, screen.height + 0.16, 0.08],
    [0, screen.y, screen.z + 0.15],
    "#0d0c0b",
  );
  // Lectern and microphone.
  const x = -stage.half * 0.5;
  kit.box(
    "wood",
    [0.55, 1.05, 0.4],
    [x, y + 0.525, stage.front - 1.5],
    "#7d5535",
    { grain: 0.9 },
  );
  kit.box(
    "wood",
    [0.66, 0.05, 0.52],
    [x, y + 1.1, stage.front - 1.5],
    "#8d633f",
    { grain: 0.9, turn: [0.22, 0, 0] },
  );
  kit.tube(
    "metal",
    [x, y + 1.1, stage.front - 1.5],
    [x, y + 1.42, stage.front - 1.6],
    0.008,
    "#c2ccc9",
    5,
  );
  micStand(kit, stage.half * 0.18, y, stage.front - 1.4);
  const lamps: Lamp[] = [];
  const rows = Math.max(2, Math.round((back - 4) / 3.4));
  const across = Math.max(2, Math.round(hw / 1.9));
  range(rows).forEach((row) =>
    spread(across, hw * 0.66).forEach((lx) => {
      const z = 4.2 + ((back - 5.6) * row) / Math.max(1, rows - 1);
      kit.tube(
        "satin",
        [lx, rig + 0.1, z],
        [lx, height + 0.6, z],
        0.008,
        "#15100d",
        4,
        "overhead",
      );
      kit.add(
        "satin",
        new THREE.CylinderGeometry(0.09, 0.24, 0.17, 16, 1, true),
        "#231a14",
        { at: [lx, rig + 0.02, z] },
        "overhead",
      );
      kit.add(
        "glow",
        new THREE.SphereGeometry(0.085, 10, 8),
        scaled("#ffdca6", 1.8),
        { at: [lx, rig - 0.03, z] },
        "overhead",
      );
      lamps.push({ at: p(lx, rig - 0.05, z), color: "#ffc67d", size: 0.6 });
    }),
  );
  const reach = rig - y;
  return {
    key: {
      // Far enough back to shine through the arch, not on the wall above it.
      from: p(-hw * 0.25, rig, stage.front + reach * 1.3),
      to: p(0, y + 0.4, stage.front - 1.5),
      color: "#ffe6c4",
      power: 54 * reach * reach,
      angle: 0.36,
    },
    more: [
      {
        from: p(hw * 0.4, rig, stage.front + reach),
        to: p(0, y, stage.back + 0.8),
        color: "#ffd3a0",
        power: 26 * reach * reach,
        angle: 0.4,
      },
    ],
    beams: [],
    lamps,
    house: { sky: "#ffe8cf", ground: "#6a5648", power: 3 },
    down: 0.18,
    background: "#080605",
    spill: 9 * Math.sqrt(screen.width * screen.height),
  };
}

export function furnish(kit: Kit, layout: Layout, dims: Dims, accent: string) {
  switch (dims.room) {
    case "concert":
      return concert(kit, layout, dims, accent);
    case "cinema":
      return cinema(kit, layout, dims);
    case "comedy":
      return comedy(kit, layout, dims);
    case "sports":
      return sports(kit, layout, dims, accent);
    case "auditorium":
      return auditorium(kit, layout, dims);
  }
}
/** Row letters stand at the ends of every row, and in its aisles. */
export function rowSigns(layout: Layout) {
  return stepsOf(layout).flatMap((steps) =>
    steps.flatMap(({ letter, radius, y, walks }) =>
      letter === null
        ? []
        : walks.map((at) => ({
            text: letter,
            x: Math.sin(at / radius) * radius,
            y: y + eyeHeight * 0.42,
            z: Math.cos(at / radius) * radius - layout.curve,
            size: 0.42,
          })),
    ),
  );
}
