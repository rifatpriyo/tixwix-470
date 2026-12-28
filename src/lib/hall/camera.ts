import type { Dims } from "./dims";
import {
  eyePoint,
  floorAt,
  type Layout,
  type Point,
  type Spot,
  type Zone,
} from "./layout";
import {
  blockOrbit,
  orbitPose,
  stadiumFlight,
  stadiumPreset,
  stadiumSeat,
  stadiumTour,
} from "./stadium/cameras";
import { solidAt } from "./stadium/bowl";

/** Where the cameras stand and how they travel. Plain numbers, no three.js. */

export type Preset = "overview" | "stage" | "top";
/** `up` is where the top of the picture points. Only the top view changes it,
    so that the stage is at the top, as on the seat map. */
export type Pose = { eye: Point; at: Point; up: Point; fov: number };

export const standing: Point = { x: 0, y: 1, z: 0 };
const radians = Math.PI / 180;
/** Vertical angle that shows at least `across` degrees from side to side, and
    never less than `fov` degrees from top to bottom. */
export function fitFov(fov: number, across: number, aspect: number) {
  const needed =
    2 * Math.atan(Math.tan((across * radians) / 2) / aspect) * (1 / radians);
  return Math.min(88, Math.max(fov, needed));
}

/** How far a point is from the middle of the picture: 1 is at its edge, and
    more is outside. */
export function offCentre(
  { eye, at, fov }: Pose,
  point: Point,
  aspect: number,
) {
  const unit = (v: Point) => {
    const long = Math.hypot(v.x, v.y, v.z);
    return { x: v.x / long, y: v.y / long, z: v.z / long };
  };
  const cross = (a: Point, b: Point) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y + a.z * b.z;
  const minus = (a: Point, b: Point) => ({
    x: a.x - b.x,
    y: a.y - b.y,
    z: a.z - b.z,
  });
  const ahead = unit(minus(at, eye));
  const right = unit(cross(ahead, standing));
  const up = cross(right, ahead);
  const to = minus(point, eye);
  const deep = dot(to, ahead);
  if (deep <= 0) return Infinity;
  const half = Math.tan((fov * radians) / 2) * deep;
  return Math.max(
    Math.abs(dot(to, up)) / half,
    Math.abs(dot(to, right)) / (half * aspect),
  );
}
/** The overview of a hall with a balcony. The balcony hides the seats before it
    from anybody behind it, so this looks steeply down through the open roof and
    goes back until the whole hall is in the picture. */
function overBalcony(
  dims: Dims,
  layout: Layout,
  aspect: number,
  aside: number,
): Pose {
  const { space, stage, screen } = dims;
  const { top, back, halfWidth, balcony } = layout;
  const steps = balcony!.steps;
  const ends = steps[0].radius - layout.curve - 2;
  const all: Point[] = [-1, 1].flatMap((side) => [
    { x: side * halfWidth, y: top, z: back },
    { x: side * halfWidth, y: steps[0].y + 1, z: ends },
    { x: side * stage.half, y: stage.height, z: stage.front },
    { x: side * screen.width * 0.5, y: screen.y, z: screen.z },
  ]);
  const at = {
    x: 0,
    y: top * 0.4,
    z: (stage.front + back) / 2,
  };
  const steep = 44 * radians;
  const pose = (away: number, fov: number): Pose => ({
    eye: {
      x: -dims.halfWidth * 0.2 * aside,
      y: Math.min(space.max.y, at.y + away * Math.sin(steep)),
      z: Math.min(space.max.z, at.z + away * Math.cos(steep)),
    },
    at,
    up: standing,
    fov,
  });
  const fits = (one: Pose) =>
    all.every((point) => offCentre(one, point, aspect) < 0.94);
  let away = back * 0.6 + 6;
  while (!fits(pose(away, 48)) && away < 70) away += 0.5;
  let fov = 48;
  while (!fits(pose(away, fov)) && fov < 80) fov += 2;
  return pose(away, fov);
}

export function presetPose(
  preset: Preset,
  dims: Dims,
  layout: Layout,
  aspect: number,
): Pose {
  if (layout.stadium) return stadiumPreset(preset, layout, aspect);
  const { space, stage } = dims;
  const { top, balcony } = layout;
  const middle = (layout.back + 5) / 2;
  if (preset === "top") {
    const fov = 40;
    const front = stage.front - (dims.room === "cinema" ? 0.6 : 2);
    const back = layout.back + 0.9;
    const across = layout.halfWidth + 0.7;
    const slope = Math.tan((fov * radians) / 2);
    const above = Math.max((back - front) / 2, across / aspect) / slope;
    return {
      eye: {
        x: 0,
        y: Math.min(space.max.y, top + above + 0.6),
        z: (front + back) / 2,
      },
      at: { x: 0, y: 0, z: (front + back) / 2 },
      up: { x: 0, y: 0, z: -1 },
      fov,
    };
  }
  if (preset === "stage")
    return {
      eye: {
        x: 0,
        y: stage.height + 1.75,
        z: Math.max(space.min.z, stage.front - 0.9),
      },
      at: { x: 0, y: top * 0.45 + 0.6, z: middle + 1 },
      up: standing,
      fov: fitFov(52, 74, aspect),
    };
  // From a little to one side, but a narrow picture has no room for that.
  const aside = Math.min(1, Math.max(0, aspect - 0.5));
  if (balcony) return overBalcony(dims, layout, aspect, aside);
  const eye = {
    x: -dims.halfWidth * 0.34 * aside,
    y: Math.min(dims.rig - 0.3, Math.max(top + 3.6, dims.height * 0.86)),
    z: space.max.z - 0.1,
  };
  const fov = fitFov(62, 72, aspect);
  const { screen } = dims;
  // Look down at the seats, but not so far that the top of the screen is lost.
  const highest = Math.atan2(
    screen.y + screen.height / 2 - eye.y,
    eye.z - screen.z,
  );
  const tilt = highest - Math.atan(0.88 * Math.tan((fov * radians) / 2));
  const z = middle - 1;
  return {
    eye,
    at: {
      x: dims.halfWidth * 0.05 * aside,
      y: Math.max(
        top * 0.3 - (1 - aside),
        eye.y + Math.tan(tilt) * (eye.z - z),
      ),
      z,
    },
    up: standing,
    fov,
  };
}
/** One section, from above and behind it, with the front in the picture. */
export function sectionPose(
  zone: Zone,
  dims: Dims,
  layout: Layout,
  aspect: number,
): Pose {
  if (layout.stadium)
    return orbitPose(layout.stadium, blockOrbit(zone, layout.stadium, aspect));
  const { front, back } = zone;
  const depth = back.z - front.z;
  const eye = keepInside(
    { x: back.x * 1.08, y: back.y + 3.1 + depth * 0.12, z: back.z + 0.9 },
    dims,
    layout,
  );
  return {
    eye,
    at: {
      x: mix(front.x, dims.focus.x, 0.5),
      y: mix(front.y + 0.6, dims.focus.y, 0.45),
      z: mix(front.z, dims.focus.z, 0.45),
    },
    up: standing,
    fov: fitFov(58, 70, aspect),
  };
}
export const seatPose = (spot: Spot, dims: Dims, aspect: number): Pose =>
  dims.room === "sports"
    ? stadiumSeat(spot, aspect)
    : {
        eye: eyePoint(spot),
        at: dims.focus,
        up: standing,
        fov: fitFov(52, 64, aspect),
      };

/** Keeps a free camera inside the room and above people's heads. */
export function keepInside(eye: Point, dims: Dims, layout: Layout): Point {
  const { min, max } = dims.space;
  const x = Math.min(max.x, Math.max(min.x, eye.x));
  const z = Math.min(max.z, Math.max(min.z, eye.z));
  const over = z > 4 ? floorAt(layout, x, z) + 1.75 : dims.stage.height + 1.2;
  const ceiling =
    dims.rig === Infinity || layout.balcony
      ? max.y
      : Math.max(dims.rig - 0.3, over);
  return { x, y: Math.min(ceiling, Math.max(over, eye.y)), z };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export type Path = (t: number) => Point;
export function bezier(a: Point, b: Point, c: Point, d: Point): Path {
  const at = (axis: keyof Point, t: number) => {
    const s = 1 - t;
    return (
      s * s * s * a[axis] +
      3 * s * s * t * b[axis] +
      3 * s * t * t * c[axis] +
      t * t * t * d[axis]
    );
  };
  return (t) => ({ x: at("x", t), y: at("y", t), z: at("z", t) });
}
/** True when a camera at this point would be inside a seat, a floor or the
    stage. A seat's back ends 1.02 m above its floor. Nothing flies below a
    balcony, so all of it counts as floor. */
export function blocked(point: Point, dims: Dims, layout: Layout) {
  if (layout.stadium)
    return point.y <= solidAt(layout.stadium, point.x, point.z);
  if (
    point.y < dims.stage.height + 0.25 &&
    point.z < dims.stage.front + 0.2 &&
    Math.abs(point.x) < dims.stage.half
  )
    return true;
  if (point.z > 4.4 && point.y < floorAt(layout, point.x, point.z) + 0.3)
    return true;
  const { balcony, curve } = layout;
  if (balcony && point.y < balcony.rail + 0.1) {
    const from = Math.hypot(point.x, point.z + curve);
    if (from > balcony.front - 0.1 && from < balcony.front + 0.25) return true;
  }
  return layout.spots.some(
    (spot) =>
      point.y < spot.y + 1.08 &&
      Math.abs(point.x - spot.x) < 0.36 &&
      Math.abs(point.z - spot.z) < 0.42,
  );
}
/** A curve from one place to another that rises just enough to clear every
    seat. It leaves and arrives vertically, the only way out of a full row.
    Both ends are inside the room, and so is every point of a curve like this. */
export function flight(
  from: Point,
  to: Point,
  dims: Dims,
  layout: Layout,
): Path {
  if (layout.stadium) return stadiumFlight(from, to, layout.stadium);
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  // Above the lamps they are not drawn. Between two places below them they
  // should not blink, unless there is a balcony to rise over.
  const low = !layout.balcony && Math.max(from.y, to.y) < dims.rig - 0.15;
  const ceiling = low
    ? Math.min(dims.rig - 0.2, dims.space.max.y)
    : dims.space.max.y;
  for (let lift = 0.25 + far * 0.03; ; lift += 0.35) {
    const high = Math.min(ceiling, Math.max(from.y, to.y) + lift);
    const path = bezier(
      from,
      { x: mix(from.x, to.x, 0.08), y: high, z: mix(from.z, to.z, 0.08) },
      { x: mix(from.x, to.x, 0.92), y: high, z: mix(from.z, to.z, 0.92) },
      to,
    );
    let clear = true;
    for (let step = 1; clear && step < 60; step++)
      clear = !blocked(path(step / 60), dims, layout);
    if (clear || lift > 12) return path;
  }
}
/** Long enough to follow, short enough not to wait for. */
export const flightTime = (from: Point, to: Point, stadium = false) => {
  const far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  return stadium
    ? Math.min(3000, 800 + 14 * far)
    : Math.min(1500, 550 + 55 * far);
};
export const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The stops of the 20 second tour, ending where it began. */
export function tourStops(dims: Dims, layout: Layout, aspect: number): Pose[] {
  if (layout.stadium) return stadiumTour(layout, aspect);
  const overview = presetPose("overview", dims, layout, aspect);
  const stage = presetPose("stage", dims, layout, aspect);
  const { back, top } = layout;
  const side = Math.min(dims.space.max.x, dims.halfWidth * 0.7);
  const fov = overview.fov;
  const stop = (eye: Point, at: Point): Pose => ({
    eye: keepInside(eye, dims, layout),
    at,
    up: standing,
    fov,
  });
  return [
    overview,
    stop({ x: side, y: top + 2.4, z: back }, dims.focus),
    stop(
      { x: side, y: 2.5, z: 5.2 },
      { x: 0, y: dims.focus.y, z: dims.stage.front - 0.5 },
    ),
    stop({ x: 0, y: 2.2, z: 4.4 }, dims.focus),
    { ...stage, fov: fitFov(50, 66, aspect) },
    stop(
      { x: -side, y: Math.max(3.4, top * 0.6 + 2), z: 5 },
      { x: side * 0.3, y: top * 0.4, z: (back + 5) / 2 },
    ),
    overview,
  ];
}
