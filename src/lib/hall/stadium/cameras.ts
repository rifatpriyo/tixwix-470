// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import {
  bezier,
  fitFov,
  offCentre,
  standing,
  type Path,
  type Pose,
  type Preset,
} from "../camera";
import type { Layout, Point, Spot, Zone } from "../layout";
import { eyePoint } from "../layout";
import { offsetOf, outline, ringAt, solidAt, turnAt, type Bowl } from "./bowl";

/** The cameras of the stadium. Plain numbers, no three.js. */

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Point, b: Point, t: number): Point => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
  z: mix(a.z, b.z, t),
});
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

/** A camera that goes around a point. `turn` is the side it looks from, as the
    turn of a seat there, and `tilt` how steeply it looks down. */
export type Orbit = { at: Point; turn: number; tilt: number; far: number };
const lens = 42;
const nearest = 12;
const homeAt: Point = { x: 0, y: 2, z: 0 };

/** Lifts a camera out of whatever it would be inside of. */
export function above(bowl: Bowl, eye: Point): Point {
  return { ...eye, y: Math.max(eye.y, solidAt(bowl, eye.x, eye.z) + 1.2) };
}
export function orbitPose(bowl: Bowl, { at, turn, tilt, far }: Orbit): Pose {
  const flat = Math.cos(tilt) * far;
  return {
    eye: above(bowl, {
      x: at.x + Math.sin(turn) * flat,
      y: at.y + Math.sin(tilt) * far,
      z: at.z + Math.cos(turn) * flat,
    }),
    at,
    up: standing,
    fov: lens,
  };
}
/** The whole stadium from above at an angle, along the pitch, so that the roof
    hides neither the first stand nor the one opposite. */
export function homeOrbit(bowl: Bowl, aspect: number): Orbit {
  const { roof } = bowl;
  const orbit = { at: homeAt, turn: Math.PI + 1.08, tilt: 0.68 };
  const edge = Array.from({ length: 24 }, (_, i) => {
    const { x, z } = ringAt(bowl, roof.outer, i * 25);
    return { x, y: i % 2 ? roof.high : 6, z };
  });
  let far = 120;
  const fits = () => {
    const pose = orbitPose(bowl, { ...orbit, far });
    return edge.every((point) => offCentre(pose, point, aspect) < 1.03);
  };
  while (!fits() && far < 700) far += 5;
  return { ...orbit, far };
}
/** One of our stands, seen from over the pitch. */
export function blockOrbit(zone: Zone, bowl: Bowl, aspect: number): Orbit {
  const { front, back, width } = zone;
  const at = between(front, back, 0.45);
  const half = Math.tan((lens * Math.PI) / 360);
  const deep = Math.hypot(back.z - front.z, back.x - front.x, back.y - front.y);
  return {
    at: { ...at, y: at.y + 0.6 },
    turn: turnAt(bowl, at.x, at.z) + Math.PI,
    tilt: 0.5,
    far: Math.max(
      nearest + 4,
      (width / 2 + 2.2) / (half * aspect) + deep * 0.25,
      (deep / 2 + 2.6) / half,
    ),
  };
}
/** Keeps a camera where it can see something. All the way around from far away,
    and in front of the stand from close up. */
export function limited(orbit: Orbit, bowl: Bowl, most: number): Orbit {
  const far = clamp(orbit.far, nearest, most);
  const { at } = orbit;
  let { turn } = orbit;
  if (offsetOf(bowl, at.x, at.z) > -6) {
    const facing = turnAt(bowl, at.x, at.z) + Math.PI;
    const room = mix(1.05, Math.PI, smooth((far - 55) / 60));
    const off = Math.atan2(Math.sin(turn - facing), Math.cos(turn - facing));
    if (room < Math.PI) turn = facing + clamp(off, -room, room);
  }
  return { at, turn, tilt: clamp(orbit.tilt, 0.16, 1.38), far };
}
/** Closer to one of our stands, or back to the whole stadium. */
export function zoomed(
  orbit: Orbit,
  factor: number,
  goal: Point,
  most: number,
): Orbit {
  const far = clamp(orbit.far * factor, nearest, most);
  const at =
    far < orbit.far
      ? between(orbit.at, goal, 1 - (far - nearest) / (orbit.far - nearest))
      : between(
          orbit.at,
          homeAt,
          far >= most ? 1 : (far - orbit.far) / (most - orbit.far),
        );
  return { ...orbit, at, far };
}
/** The one of our stands that is most in the middle of the picture. */
export function aimedAt(zones: Zone[], { eye, at }: Pose, bowl: Bowl): Point {
  const ahead = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
  const score = ({ front, back }: Zone) => {
    const to = between(front, back, 0.5);
    const way = [to.x - eye.x, to.y - eye.y, to.z - eye.z];
    const turn = turnAt(bowl, to.x, to.z);
    const seen = Math.sin(turn) * way[0] + Math.cos(turn) * way[2] > 0 ? 1 : 0;
    const dot = way.reduce((sum, value, axis) => sum + value * ahead[axis], 0);
    return seen + dot / Math.hypot(...way) / Math.hypot(...ahead);
  };
  const [best] = zones.toSorted((one, other) => score(other) - score(one));
  return best ? between(best.front, best.back, 0.45) : homeAt;
}

export function stadiumPreset(
  preset: Preset,
  layout: Layout,
  aspect: number,
): Pose {
  const bowl = layout.stadium!;
  if (preset === "overview") return orbitPose(bowl, homeOrbit(bowl, aspect));
  if (preset === "top") {
    const fov = 40;
    const slope = Math.tan((fov * Math.PI) / 360);
    const above = Math.max(layout.back, layout.halfWidth / aspect) / slope;
    return {
      eye: { x: 0, y: bowl.roof.high + above * 1.03, z: 0 },
      at: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: -1 },
      fov,
    };
  }
  // Beside the centre spot, looking at the first stand.
  const [zone] = layout.zones;
  return {
    eye: { x: 0, y: 1.75, z: -8 },
    at: zone
      ? { x: 0, y: mix(zone.front.y, zone.back.y, 0.5) + 3, z: zone.back.z }
      : { x: 0, y: 8, z: 60 },
    up: standing,
    fov: fitFov(46, 60, aspect),
  };
}
export function stadiumSeat(spot: Spot, aspect: number): Pose {
  return {
    eye: eyePoint(spot),
    // The middle of the pitch, but turned a little to what is just in front.
    at: { x: spot.x * 0.3, y: 0.4, z: spot.z * 0.12 },
    up: standing,
    fov: fitFov(54, 68, aspect),
  };
}

/** A curve over the pitch. Whoever leaves or takes a seat goes over the rows in
    front of it, never through the stand behind or the roof above. */
export function stadiumFlight(from: Point, to: Point, bowl: Bowl): Path {
  const inside = ({ x, z }: Point) => {
    const offset = offsetOf(bowl, x, z);
    return offset > bowl.tiers[0].front && offset < bowl.roof.inner;
  };
  const inwards = (point: Point, reach: number, rise: number): Point => {
    if (!inside(point)) return { ...point, y: point.y + rise };
    const turn = turnAt(bowl, point.x, point.z);
    return {
      x: point.x - Math.sin(turn) * reach,
      y: point.y + rise,
      z: point.z - Math.cos(turn) * reach,
    };
  };
  const far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  // Between two places in the same stand a low hop is enough.
  for (let lift = Math.min(8, far * 0.12), tries = 0; ; tries++, lift += 3) {
    const reach = Math.min(46, 1.5 + lift * 1.3);
    const path = bezier(
      from,
      inwards(from, reach, lift),
      inwards(to, reach, lift),
      to,
    );
    let clear = true;
    for (let step = 1; clear && step < 90; step++) {
      const point = path(step / 90);
      const near = Math.min(
        Math.hypot(point.x - from.x, point.z - from.z),
        Math.hypot(point.x - to.x, point.z - to.z),
      );
      clear = near < 0.5 || point.y > solidAt(bowl, point.x, point.z);
    }
    if (clear || tries > 60) return path;
  }
}

/** The stops of the tour, ending where it began. */
export function stadiumTour(layout: Layout, aspect: number): Pose[] {
  const bowl = layout.stadium!;
  const home = homeOrbit(bowl, aspect);
  const overview = orbitPose(bowl, home);
  const [first, second = first] = layout.zones;
  if (!first) return [overview, overview];
  const pitch = stadiumPreset("stage", layout, aspect);
  return [
    overview,
    orbitPose(bowl, { ...home, turn: home.turn + 1.5, far: home.far * 0.8 }),
    orbitPose(bowl, blockOrbit(first, bowl, aspect)),
    pitch,
    orbitPose(bowl, {
      ...blockOrbit(second, bowl, aspect),
      tilt: 0.42,
      far: 48,
    }),
    orbitPose(bowl, { ...home, turn: home.turn - 1.2, far: home.far * 0.7 }),
    overview,
  ];
}

/** The outline of each of our sections, for the small plan. */
export const planBlocks = (bowl: Bowl) =>
  bowl.blocks.map((block) => {
    const { front, back } = outline(bowl, block, 0.4);
    return { name: block.name, points: [...front, ...back.reverse()] };
  });
