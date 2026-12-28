import type { RoomKind } from "./kinds";
import { edges, type Layout, type Point } from "./layout";
import { field, type Bowl } from "./stadium/bowl";

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

export type Box = { min: Point; max: Point };
/** How big the room around a layout is. Everything follows from the seats, so
    24 seats get a small room and 480 a large one. */
export type Dims = {
  room: RoomKind;
  /** Side walls stand at ±halfWidth. */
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

/** A stadium is measured from the middle of its pitch. */
function measureStadium({ a, b, roof }: Bowl): Dims {
  const [x, z] = [a + 14 + roof.outer, b + 14 + roof.outer];
  return {
    room: "sports",
    halfWidth: x,
    height: roof.high,
    back: z,
    front: -z,
    stage: { half: field.x, height: 0, front: field.z, back: -field.z },
    // Two of them, one over each end.
    screen: {
      ...picture(18, 10.2),
      y: roof.low - 6.4,
      z: a + 14 + roof.inner - 1.6,
    },
    rig: Infinity,
    focus: { x: 0, y: 0, z: 0 },
    space: {
      min: { x: -900, y: 0.4, z: -900 },
      max: { x: 900, y: 1200, z: 900 },
    },
  };
}

export function measure(layout: Layout, room: RoomKind): Dims {
  if (layout.stadium) return measureStadium(layout.stadium);
  const edge = edges[room];
  const { top, balcony } = layout;
  // A cross aisle behind the last row, where the overview camera stands. Above
  // a balcony it stands higher, and needs none.
  const back = layout.back + (balcony ? 1.5 : room === "comedy" ? 2.5 : 3);
  const halfWidth = Math.max(
    layout.halfWidth + 1.5,
    room === "comedy" ? 3.6 : 4.2,
  );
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
