import { hasAisle, pitch, rowRadius } from "@/lib/hall/layout";
import type { Seat } from "@/lib/reservations";

/** The flat plan of the hall. Widths are in seats, so the page decides how big a
    seat is. Rows curve the same way as in the 3D hall. */

const aisle = 0.7;
export type PlacedSeat = {
  seat: Seat;
  /** From the centre line; the right side is positive. */
  x: number;
  /** How much nearer to the front than the middle of the row. */
  rise: number;
  /** Radians; turns the seat to face the front. */
  turn: number;
};
export type MapRow = { key: string; label: string; seats: PlacedSeat[] };

export function seatPlan(seats: Seat[]) {
  const rows = new Map<string, MapRow & { order: [string, number] }>();
  for (const seat of seats) {
    const key = `${seat.section} ${seat.row_index}`;
    const row = rows.get(key) ?? {
      key,
      label: seat.row_label,
      order: [seat.section, seat.row_index],
      seats: [],
    };
    let x = seat.seat_number - (seat.columns + 1) / 2;
    if (hasAisle(seat.columns))
      x +=
        ((seat.seat_number <= Math.ceil(seat.columns / 2) ? -1 : 1) * aisle) /
        2;
    const radius = rowRadius(seat.row_index) / pitch;
    row.seats.push({
      seat,
      x,
      rise: radius - Math.sqrt(radius ** 2 - x ** 2),
      turn: Math.asin(x / radius),
    });
    rows.set(key, row);
  }
  const list = [...rows.values()].sort(
    (a, b) => a.order[0].localeCompare(b.order[0]) || a.order[1] - b.order[1],
  );
  for (const row of list) row.seats.sort((a, b) => a.x - b.x);
  const all = list.flatMap((row) => row.seats);
  return {
    rows: list as MapRow[],
    width: 1 + 2 * Math.max(0, ...all.map(({ x }) => Math.abs(x))),
    /** Room the first row needs above it for its raised ends. */
    rise: Math.max(0, ...(list[0]?.seats.map(({ rise }) => rise) ?? [])),
  };
}
export type SeatPlan = ReturnType<typeof seatPlan>;

/** Where a key takes the focus from a seat, or null for any other key. Taken
    seats count too, because their view can still be looked at. */
export function seatAfterKey(
  { rows }: SeatPlan,
  from: string,
  key: string,
  whole = false,
): string | null {
  const row = rows.findIndex((r) => r.seats.some((s) => s.seat.id === from));
  if (row < 0) return null;
  const { seats } = rows[row];
  const at = seats.findIndex((s) => s.seat.id === from);
  const id = (r: number, s: number) => rows[r].seats[s].seat.id;
  const beside = (step: number) => {
    const next = rows[row + step];
    if (!next) return from;
    const { x } = seats[at];
    return next.seats.reduce((best, seat) =>
      Math.abs(seat.x - x) < Math.abs(best.x - x) ? seat : best,
    ).seat.id;
  };
  switch (key) {
    case "ArrowLeft":
      return id(row, Math.max(0, at - 1));
    case "ArrowRight":
      return id(row, Math.min(seats.length - 1, at + 1));
    case "ArrowUp":
      return beside(-1);
    case "ArrowDown":
      return beside(1);
    case "Home":
      return whole ? id(0, 0) : id(row, 0);
    case "End":
      return whole
        ? id(rows.length - 1, rows.at(-1)!.seats.length - 1)
        : id(row, seats.length - 1);
    default:
      return null;
  }
}
