import type { Seat } from "@/lib/reservations";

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
>;
export type RoomKind =
  "concert" | "cinema" | "comedy" | "sports" | "auditorium";
export type Point = { x: number; y: number; z: number };
/** `y` is the floor under the seat. `turn` rotates it to face the front. */
export type Spot = Point & { turn: number };
/** What every row must be able to see: the front edge of the stage, the bottom
    of the screen or the near side of the pitch. */
export type Edge = { height: number; z: number };

export const pitch = 0.56;
export const rowDepth = 0.95;
/** Eye height of a seated person above the floor. */
export const eyeHeight = 1.2;
const aisle = 1.2;
const first = 5;
const clear = 0.12;
const riserMax = 0.5;
/** Rows are arcs around a point this far behind z = 0. */
export const curve = 9;

export const edges: Record<RoomKind, Edge> = {
  concert: { height: 1, z: 1.7 },
  cinema: { height: 1.1, z: 0.2 },
  comedy: { height: 0.7, z: 0.7 },
  sports: { height: 0, z: -3 },
  auditorium: { height: 1, z: 1.7 },
};

export function roomFor(category: string): RoomKind {
  if (category === "concert" || category === "comedy" || category === "sports")
    return category;
  return category === "movie" ? "cinema" : "auditorium";
}

/** Floor height of each row, using the rule real theatres use: each row sees
    the edge 12 cm above the eyes in front, which is about the top of a head. */
export function rowHeights(rows: number, edge: Edge) {
  const heights = [0];
  let eye = eyeHeight - edge.height;
  let distance = first - edge.z;
  for (let row = 1; row < rows; row++) {
    // Rows curve, so seats at the side look slightly along the row in front.
    // Another 8 mm covers that.
    const needed =
      ((eye + clear + 0.008) * (distance + rowDepth)) / distance +
      edge.height -
      eyeHeight;
    const before = heights[row - 1];
    heights.push(Math.min(before + riserMax, Math.max(before, needed)));
    eye = heights[row] + eyeHeight - edge.height;
    distance += rowDepth;
  }
  return heights;
}
export const rowRadius = (row: number) => first + row * rowDepth + curve;
/** Rows of ten or more have an aisle in the middle. */
export const hasAisle = (columns: number) => columns >= 10;

function place(seat: HallSeat, heights: number[]): Spot {
  const { row_index: row, seat_number: number, columns } = seat;
  let x = (number - (columns + 1) / 2) * pitch;
  if (hasAisle(columns))
    x += ((number <= Math.ceil(columns / 2) ? -1 : 1) * aisle) / 2;
  const radius = rowRadius(row);
  const turn = x / radius;
  return {
    x: Math.sin(turn) * radius,
    y: heights[row],
    z: Math.cos(turn) * radius - curve,
    turn,
  };
}

export type Layout = {
  spots: Spot[];
  /** Floor height by row index. */
  heights: number[];
  columns: number;
  /** From the middle to the outside of the last seat. */
  halfWidth: number;
  /** The seat that stands furthest back. */
  back: number;
};
export function layoutHall(seats: HallSeat[], room: RoomKind): Layout {
  const rows = 1 + Math.max(0, ...seats.map((seat) => seat.row_index));
  const heights = rowHeights(rows, edges[room]);
  const spots = seats.map((seat) => place(seat, heights));
  return {
    spots,
    heights,
    columns: Math.max(1, ...seats.map((seat) => seat.columns)),
    halfWidth: pitch / 2 + Math.max(0, ...spots.map(({ x }) => Math.abs(x))),
    back: Math.max(first, ...spots.map(({ z }) => z)),
  };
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
  const order = seats
    .map((seat, index) => ({ seat, index }))
    .filter(({ seat }) => chosen.has(seat.id))
    .sort(
      (a, b) =>
        a.seat.row_index - b.seat.row_index ||
        a.seat.seat_number - b.seat.seat_number,
    );
  for (const { seat, index } of order) {
    const run = runs.at(-1);
    const before = run && seats[run.last];
    if (
      before?.row_index === seat.row_index &&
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
    text: `About ${Math.round(distance)} m from the ${fronts[room]}, ${
      side < 0.45
        ? "in the middle"
        : `${side.toFixed(1)} m ${spot.x < 0 ? "left" : "right"} of the middle`
    }.`,
  };
}
