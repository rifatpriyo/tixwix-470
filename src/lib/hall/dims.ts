import { edges, type Layout, type Point, type RoomKind } from "./layout";

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

export type Box = { min: Point; max: Point };
/** How big the room around a layout is. Everything follows from the seats, so
    24 seats get a small room and 480 a large one. */
export type Dims = {
  room: RoomKind;
  /** Side walls stand at ±halfWidth, or the ends of the stand outdoors. */
  halfWidth: number;
  height: number;
  /** z of the wall behind the last row. */
  back: number;
  /** z of the wall behind the stage. */
  front: number;
  /** Half width, height and front and back z of the stage or pitch. */
  stage: { half: number; height: number; front: number; back: number };
  screen: { width: number; height: number; y: number; z: number };
  /** Lamps hang here. Cameras above it do not draw them. */
  rig: number;
  /** What a person in a seat looks at. */
  focus: Point;
  /** Cameras stay inside this box. */
  space: Box;
};

/** The largest 16:9 picture that fits. */
function picture(width: number, height: number, ratio = 16 / 9) {
  const w = Math.min(width, height * ratio);
  return { width: w, height: w / ratio };
}

export function measure(layout: Layout, room: RoomKind): Dims {
  const edge = edges[room];
  const { top, balcony } = layout;
  // A cross aisle behind the last row, where the overview camera stands. Above
  // a balcony it stands higher, and needs none.
  const back =
    layout.back +
    (room === "sports" || balcony ? 1.5 : room === "comedy" ? 2.5 : 3);
  const halfWidth = Math.max(
    layout.halfWidth + (room === "sports" ? 0.9 : 1.5),
    room === "comedy" ? 3.6 : 4.2,
  );
  if (room === "sports") {
    const half = Math.max(12, halfWidth * 1.7);
    const depth = half * 1.15;
    const far = edge.z - depth;
    const height = Math.max(11, top + 6);
    const screen = picture(half * 0.62, 5.2);
    return {
      room,
      halfWidth,
      height,
      back,
      front: far - 7,
      stage: { half, height: 0, front: edge.z, back: far },
      screen: { ...screen, y: 2.6 + screen.height / 2, z: far - 3.4 },
      rig: Infinity,
      focus: { x: 0, y: 0.6, z: edge.z - depth * 0.42 },
      space: {
        min: { x: -halfWidth - 3, y: 0.4, z: far + 1 },
        max: {
          x: halfWidth + 3,
          y: height + 50,
          z: back + (balcony ? (back - edge.z) * 0.35 : 3.5),
        },
      },
    };
  }
  const small = room === "comedy";
  const height = clamp(
    Math.max(
      top + (small || balcony ? 3.4 : 4.6),
      halfWidth * (small ? 0.78 : 1.2),
    ),
    small ? 4.2 : 6.2,
    Math.max(15, top + 3.4),
  );
  const depth =
    room === "cinema"
      ? 0
      : small
        ? clamp(halfWidth * 0.55, 2.4, 3.6)
        : clamp(halfWidth * 0.8, 3.8, 7);
  const stageBack = edge.z - depth;
  const half =
    room === "cinema"
      ? halfWidth
      : small
        ? clamp(halfWidth * 0.62, 2, 4.4)
        : halfWidth - clamp(halfWidth * 0.16, 0.7, 1.8);
  const bottom =
    room === "cinema" ? edge.height : edge.height + (small ? 1.7 : 0.9);
  const screen =
    room === "cinema"
      ? picture(halfWidth * 2 - 1.5, height - bottom - 0.9, 2)
      : picture(
          half * (small ? 0.62 : room === "concert" ? 1.62 : 1.2),
          height - bottom - (small ? 0.7 : 1.5),
        );
  const front = room === "cinema" ? edge.z - 0.9 : stageBack - 0.5;
  return {
    room,
    halfWidth,
    height,
    back,
    front,
    stage: { half, height: edge.height, front: edge.z, back: stageBack },
    screen: {
      ...screen,
      y: bottom + screen.height / 2,
      z: room === "cinema" ? edge.z : stageBack + 0.12,
    },
    rig: height - (small ? 0.55 : 0.95),
    focus:
      room === "cinema"
        ? { x: 0, y: bottom + screen.height * 0.46, z: edge.z }
        : { x: 0, y: edge.height + 1.45, z: edge.z - depth * 0.45 },
    space: {
      min: {
        x: -halfWidth + 0.5,
        y: 0.5,
        z: room === "cinema" ? 0.9 : front + 1.2,
      },
      // Rooms are open above the lamps, so the top view needs no hole.
      // Behind a balcony the camera goes back over the wall, which is only
      // drawn from inside, to see the seats before it.
      max: {
        x: halfWidth - 0.5,
        y: height + 50,
        z: balcony ? back + (back - front) * 0.35 : back - 0.35,
      },
    },
  };
}
