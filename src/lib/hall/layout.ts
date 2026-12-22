import {
  along,
  arrange,
  pitch,
  rowDepth,
  walks,
  type Arrangement,
  type Band,
} from "@/lib/arrangement";
import type { Level, Seat, Section } from "@/lib/reservations";

/** Turns seat records into places in a room. Units are metres. The audience
    looks towards -z, the middle of the first row stands at z = 5, and x grows to
    the right as the audience sees it. No three.js here, so tests can run it. */

export type HallSeat = Pick<
  Seat,
  | "id"
  | "category_id"
  | "section"
  | "row_label"
  | "row_index"
  | "seat_number"
  | "columns"
  | "label"
  | "available"
  | "level"
  | "accessible"
  | "blocked"
>;
export type RoomKind =
  "concert" | "cinema" | "comedy" | "sports" | "auditorium";
export type Point = { x: number; y: number; z: number };
/** `y` is the floor under the seat. `turn` rotates it to face the front. */
export type Spot = Point & { turn: number; level: Level };
/** What every row must be able to see: the front edge of the stage, the bottom
    of the screen or the near side of the pitch. */
export type Edge = { height: number; z: number };

/** Eye height of a seated person above the floor. */
export const eyeHeight = 1.2;
const first = 5;
const clear = 0.12;

export const edges: Record<RoomKind, Edge> = {
  concert: { height: 1, z: 1.7 },
  cinema: { height: 1.1, z: 0.2 },
  comedy: { height: 0.7, z: 0.7 },
  sports: { height: 0, z: -3 },
  auditorium: { height: 1, z: 1.7 },
};
export const roomKinds = Object.keys(edges) as [RoomKind, ...RoomKind[]];

export function roomFor(category: string): RoomKind {
  if (category === "concert" || category === "comedy" || category === "sports")
    return category;
  return category === "movie" ? "cinema" : "auditorium";
}

/** The room of an inventory answer, or null when nothing can be drawn. Before
    halls had sections, every mapped event answered "concert-hall-v1". */
export function roomOf(
  preview: string | null,
  category: string,
): RoomKind | null {
  if (preview === "concert-hall-v1") return roomFor(category);
  return roomKinds.find((kind) => kind === preview) ?? null;
}

/** Floor height of each row, using the rule real theatres use: each row sees
    the edge 12 cm above the eyes in front, which is about the top of a head.
    `false` is a row to walk along, halfway up to the next one. */
function climb(
  seated: boolean[],
  edge: Edge,
  from: { height: number; z: number },
  /** The highest step that is still comfortable. */
  most: number,
) {
  const heights = [from.height];
  let last = 0;
  for (let row = 1; row < seated.length; row++) {
    if (!seated[row]) {
      heights.push(heights[last]);
      continue;
    }
    const distance = from.z + last * rowDepth - edge.z;
    const eye = heights[last] + eyeHeight - edge.height;
    // Rows curve, so seats at the side look slightly along the row in front.
    // Another 8 mm covers that.
    const needed =
      ((eye + clear + 0.008) * (distance + (row - last) * rowDepth)) /
        distance +
      edge.height -
      eyeHeight;
    const before = heights[last];
    const height = Math.min(
      before + most * (row - last),
      Math.max(before, needed),
    );
    for (let between = last + 1; between < row; between++)
      heights[between] = (before + height) / 2;
    heights.push(height);
    last = row;
  }
  return heights;
}

/** One row of the floor or the balcony, or an empty one to walk along. */
export type Step = {
  y: number;
  radius: number;
  letter: string | null;
  /** Where people walk past it, along the arc from the middle line. */
  walks: number[];
};
/** The upper storey. It begins behind the last row of the floor, so a view from
    above hides no seat. */
export type Balcony = {
  steps: Step[];
  /** Radius of its front, which hangs over the space behind the last row. */
  front: number;
  /** Radius of the wall below it. */
  wall: number;
  /** Heights of its underside and of the top of its parapet. */
  under: number;
  rail: number;
};
/** Where a section begins and ends, along its own middle. */
export type Zone = {
  name: string;
  level: Level;
  front: Point;
  back: Point;
  width: number;
};
export type Layout = {
  spots: Spot[];
  /** Rows are arcs around a point this far behind z = 0. */
  curve: number;
  floor: Step[];
  balcony: Balcony | null;
  zones: Zone[];
  /** Height of the highest floor. */
  top: number;
  /** From the middle to the outside of the last seat. */
  halfWidth: number;
  /** The seat that stands furthest back. */
  back: number;
};

/** The rows of one storey, with the empty ones between its bands. */
function rowsOf(bands: Band[]) {
  return bands.flatMap((band, index) => [
    ...(index ? [null] : []),
    ...Array.from({ length: band.rows }, (_, row) => ({ band, row })),
  ]);
}
function storey(
  bands: Band[],
  radius: number,
  heights: number[],
  letters: Map<string, string>,
): Step[] {
  return rowsOf(bands).map((place, index) => ({
    y: heights[index],
    radius: radius + index * rowDepth,
    letter:
      place &&
      (place.band.blocks
        .map(({ name }) => letters.get(`${name} ${place.row}`))
        .find(Boolean) ??
        null),
    walks: place ? walks(place.band, place.row) : [],
  }));
}
/** Heights of the balcony: people walk under it, and look over its parapet. */
const headroom = 2.35;
const slab = 0.32;
const parapet = 0.76;
/** From the last row to the front of the balcony, and on to its first row. */
const gap = 1.1;
const knees = 0.82;

export function layoutHall(
  seats: HallSeat[],
  room: RoomKind,
  sections?: Section[],
): Layout {
  const { bands, radius }: Arrangement = arrange(seats, sections);
  const curve = radius - first;
  const letters = new Map(
    seats.map((seat) => [`${seat.section} ${seat.row_index}`, seat.row_label]),
  );
  const edge = edges[room];
  const below = bands.filter(({ level }) => level === "floor");
  const above = bands.filter(({ level }) => level === "balcony");
  const seated = (list: Band[]) => rowsOf(list).map(Boolean);
  const floor = below.length
    ? storey(
        below,
        radius,
        climb(seated(below), edge, { height: 0, z: first }, 0.5),
        letters,
      )
    : // A balcony is never alone, but a hall without seats still has a floor.
      [{ y: 0, radius, letter: null, walks: [] }];
  let balcony: Balcony | null = null;
  if (above.length) {
    const last = floor.at(-1)!;
    const front = last.radius + gap;
    const height = last.y + headroom + slab;
    const start = front + knees;
    balcony = {
      steps: storey(
        above,
        start,
        climb(seated(above), edge, { height, z: start - curve }, 0.72),
        letters,
      ),
      front,
      wall: front + 1.7,
      under: height - slab,
      rail: height + parapet,
    };
  }
  const at = (step: Step, s: number): Omit<Spot, "level"> => {
    const turn = s / step.radius;
    return {
      x: Math.sin(turn) * step.radius,
      y: step.y,
      z: Math.cos(turn) * step.radius - curve,
      turn,
    };
  };
  const blocks = new Map(
    bands.flatMap((band) =>
      band.blocks.map((block) => [
        block.name,
        {
          block,
          steps: (band.level === "floor" ? floor : balcony!.steps).slice(
            band.start,
          ),
        },
      ]),
    ),
  );
  const spots = seats.map((seat): Spot => {
    const { block, steps } = blocks.get(seat.section)!;
    return {
      ...at(steps[seat.row_index], along(block, seat.seat_number)),
      level: block.level,
    };
  });
  return {
    spots,
    curve,
    floor,
    balcony,
    zones: [...blocks.values()].map(({ block, steps }) => {
      const middle = block.left + block.width / 2;
      const point = ({ x, y, z }: Point) => ({ x, y, z });
      return {
        name: block.name,
        level: block.level,
        front: point(at(steps[0], middle)),
        back: point(at(steps[block.rows - 1], middle)),
        width: block.width,
      };
    }),
    top: (balcony?.steps ?? floor).at(-1)!.y,
    halfWidth: pitch / 2 + Math.max(0, ...spots.map(({ x }) => Math.abs(x))),
    back: Math.max(first, ...spots.map(({ z }) => z)),
  };
}
/** Height of the floor at a place, or of the balcony where there is one. */
export function floorAt(
  { floor, balcony, curve }: Layout,
  x: number,
  z: number,
) {
  const from = Math.hypot(x, z + curve);
  const steps = balcony && from > balcony.front ? balcony.steps : floor;
  const row = Math.round((from - steps[0].radius) / rowDepth);
  return steps[Math.min(Math.max(0, row), steps.length - 1)].y;
}
/** Where a person in this seat looks from. */
export const eyePoint = ({ x, y, z }: Spot): Point => ({
  x,
  y: y + eyeHeight,
  z,
});

/** Chosen seats next to each other share one label, so that labels do not
    cover each other: A4 and A5 become "A4–5". */
export function chosenRuns(seats: HallSeat[], chosen: ReadonlySet<string>) {
  const runs: { text: string; first: number; last: number }[] = [];
  const places = new Map<string, number>();
  for (const { section } of seats)
    if (!places.has(section)) places.set(section, places.size);
  const order = seats
    .map((seat, index) => ({ seat, index }))
    .filter(({ seat }) => chosen.has(seat.id))
    .sort(
      (a, b) =>
        places.get(a.seat.section)! - places.get(b.seat.section)! ||
        a.seat.row_index - b.seat.row_index ||
        a.seat.seat_number - b.seat.seat_number,
    );
  for (const { seat, index } of order) {
    const run = runs.at(-1);
    const before = run && seats[run.last];
    if (
      before?.section === seat.section &&
      before.row_index === seat.row_index &&
      before.seat_number + 1 === seat.seat_number
    ) {
      run!.last = index;
      run!.text = `${seats[run!.first].label}–${seat.seat_number}`;
    } else runs.push({ text: seat.label, first: index, last: index });
  }
  return runs;
}

const fronts: Record<RoomKind, string> = {
  concert: "stage",
  cinema: "screen",
  comedy: "stage",
  sports: "pitch",
  auditorium: "stage",
};
/** Measured on the model, so they are only as true as the model is. */
export function seatFacts(spot: Spot, room: RoomKind) {
  const distance = Math.hypot(spot.x, spot.z - edges[room].z);
  const side = Math.abs(spot.x);
  return {
    distance,
    side,
    text: `About ${Math.round(distance)} m from the ${fronts[room]}${
      spot.level === "balcony" ? ` and ${Math.round(spot.y)} m up` : ""
    }, ${
      side < 0.45
        ? "in the middle"
        : `${side.toFixed(1)} m ${spot.x < 0 ? "left" : "right"} of the middle`
    }.`,
  };
}
