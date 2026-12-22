import { floorAt, type Dims } from "./dims";
import { eyePoint, type Layout, type Point, type Spot } from "./layout";

/** Where the cameras stand and how they travel. Plain numbers, no three.js. */

export type Preset = "overview" | "stage" | "top";
/** `up` is where the top of the picture points. Only the top view changes it,
    so that the stage is at the top, as on the seat map. */
export type Pose = { eye: Point; at: Point; up: Point; fov: number };

const standing: Point = { x: 0, y: 1, z: 0 };
const radians = Math.PI / 180;
/** Vertical angle that shows at least `across` degrees from side to side, and
    never less than `fov` degrees from top to bottom. */
export function fitFov(fov: number, across: number, aspect: number) {
  const needed =
    2 * Math.atan(Math.tan((across * radians) / 2) / aspect) * (1 / radians);
  return Math.min(88, Math.max(fov, needed));
}

export function presetPose(
  preset: Preset,
  dims: Dims,
  layout: Layout,
  aspect: number,
): Pose {
  const { space, stage } = dims;
  const top = layout.heights.at(-1)!;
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
      fov:
        dims.room === "sports"
          ? fitFov(38, 56, aspect)
          : fitFov(52, 74, aspect),
    };
  // From a little to one side, but a narrow picture has no room for that.
  const aside = Math.min(1, Math.max(0, aspect - 0.5));
  const eye = {
    x: -dims.halfWidth * 0.34 * aside,
    y: Math.min(dims.rig - 0.3, Math.max(top + 3.6, dims.height * 0.86)),
    z: space.max.z - 0.1,
  };
  if (dims.room === "sports") {
    eye.y = top + 4.4;
    eye.z = dims.back + 2.4;
  }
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
export const seatPose = (spot: Spot, dims: Dims, aspect: number): Pose => ({
  eye: eyePoint(spot),
  at: dims.focus,
  up: standing,
  fov: fitFov(52, 64, aspect),
});

/** Keeps a free camera inside the room and above people's heads. */
export function keepInside(eye: Point, dims: Dims, layout: Layout): Point {
  const { min, max } = dims.space;
  const x = Math.min(max.x, Math.max(min.x, eye.x));
  const z = Math.min(max.z, Math.max(min.z, eye.z));
  const over = z > 4 ? floorAt(layout, x, z) + 1.75 : dims.stage.height + 1.2;
  const ceiling =
    dims.rig === Infinity ? max.y : Math.max(dims.rig - 0.3, over);
  return { x, y: Math.min(ceiling, Math.max(over, eye.y)), z };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export type Path = (t: number) => Point;
function bezier(a: Point, b: Point, c: Point, d: Point): Path {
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
    stage. A seat's back ends 1.02 m above its floor. */
export function blocked(point: Point, dims: Dims, layout: Layout) {
  if (
    point.y < dims.stage.height + 0.25 &&
    point.z < dims.stage.front + 0.2 &&
    Math.abs(point.x) < dims.stage.half
  )
    return true;
  if (point.z > 4.4 && point.y < floorAt(layout, point.x, point.z) + 0.3)
    return true;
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
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  // Above the lamps they are not drawn. Between two places below them they
  // should not blink.
  const low = Math.max(from.y, to.y) < dims.rig - 0.15;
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
export const flightTime = (from: Point, to: Point) =>
  Math.min(
    1500,
    550 + 55 * Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z),
  );
export const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** The stops of the 20 second tour, ending where it began. */
export function tourStops(dims: Dims, layout: Layout, aspect: number): Pose[] {
  const overview = presetPose("overview", dims, layout, aspect);
  const stage = presetPose("stage", dims, layout, aspect);
  const back = layout.back;
  const top = layout.heights.at(-1)!;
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
