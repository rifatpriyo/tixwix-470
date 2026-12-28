import { along, arrange, pitch, rowDepth } from "@/lib/arrangement";
import type { Level, Seat, Section } from "@/lib/reservations";

/** The flat plan of the hall. Widths are in seats, so the page decides how big a
    seat is. Rows curve the same way as in the 3D hall. */

const aisle = 0.7;
/** Browsers and Node disagree about the last digits of a sine, and React
    compares what both of them drew. */
const round = (value: number) => Math.round(value * 1e4) / 1e4;
/** Most halls have one section, and there its name says nothing. */
export const seatName = (
  { section, label }: Pick<Seat, "section" | "label">,
  sections?: Section[],
) => ((sections?.length ?? 0) > 1 ? `${section} ${label}` : label);

export const counted = (seats: number) =>
  seats === 1 ? "1 seat" : `${seats} seats`;

export type PlacedSeat = {
  seat: Seat;
  /** From the centre line; the right side is positive. */
  x: number;
  /** How much nearer to the front than the middle of the row. */
  rise: number;
  /** Radians; turns the seat to face the front. */
  turn: number;
};
/** One row from wall to wall, over sections that stand beside each other. */
export type MapRow = { key: string; label: string; seats: PlacedSeat[] };
/** Rows that belong together, with walking space behind them. */
export type MapBand = {
  key: string;
  level: Level;
  /** The sections from left to right, and where their middles are. */
  sections: { name: string; x: number; rise: number }[];
  rows: MapRow[];
  /** Room the first row needs above it for its raised ends. */
  rise: number;
};

export function seatPlan(seats: Seat[], sections?: Section[], stadium = false) {
  const { bands, blocks, radius } = arrange(
    seats,
    sections,
    aisle * pitch,
    stadium,
  );
  const byName = new Map(blocks.map((block) => [block.name, block]));
  const rows = new Map<string, MapRow>();
  const curve = (index: number, x: number) => {
    const around = radius / pitch + (index * rowDepth) / pitch;
    return {
      rise: round(around - Math.sqrt(around ** 2 - x ** 2)),
      turn: round(Math.asin(x / around)),
    };
  };
  for (const seat of seats) {
    const block = byName.get(seat.section)!;
    const key = `${block.band} ${seat.row_index}`;
    const row = rows.get(key) ?? { key, label: seat.row_label, seats: [] };
    const x = round(along(block, seat.seat_number) / pitch);
    row.seats.push({
      seat,
      x,
      ...curve(bands[block.band].start + seat.row_index, x),
    });
    rows.set(key, row);
  }
  for (const row of rows.values()) row.seats.sort((a, b) => a.x - b.x);
  const plan = bands.map((band, index): MapBand => {
    const own = Array.from({ length: band.rows }, (_, row) =>
      rows.get(`${index} ${row}`)!,
    ).filter(Boolean);
    return {
      key: String(index),
      level: band.level,
      sections: band.blocks.map(({ name, left, width }) => {
        const x = round((left + width / 2) / pitch);
        return { name, x, rise: curve(band.start, x).rise };
      }),
      rows: own,
      rise: Math.max(0, ...(own[0]?.seats.map(({ rise }) => rise) ?? [])),
    };
  });
  const list = plan.flatMap((band) => band.rows);
  return {
    bands: plan,
    rows: list,
    width:
      1 +
      2 *
        Math.max(
          0,
          ...list.flatMap((row) => row.seats.map(({ x }) => Math.abs(x))),
        ),
  };
}
export type SeatPlan = ReturnType<typeof seatPlan>;

/** Where a key takes the focus from a seat, or null for any other key. Taken
    seats count too, because their view can still be looked at. */
export function seatAfterKey(
  { rows, bands }: SeatPlan,
  from: string,
  key: string,
  whole = false,
): string | null {
  const row = rows.findIndex((r) => r.seats.some((s) => s.seat.id === from));
  if (row < 0) return null;
  const { seats } = rows[row];
  const at = seats.findIndex((s) => s.seat.id === from);
  const id = (r: number, s: number) => rows[r].seats[s].seat.id;
  const nearest = (next: MapRow | undefined) => {
    if (!next) return from;
    const { x } = seats[at];
    return next.seats.reduce((best, seat) =>
      Math.abs(seat.x - x) < Math.abs(best.x - x) ? seat : best,
    ).seat.id;
  };
  /** The first row of the band before or after this one. */
  const band = (step: number) => {
    const now = bands.findIndex((b) => b.rows.includes(rows[row]));
    const next = bands[now + step] ?? bands[now];
    return nearest(
      step < 0 || next !== bands[now] ? next.rows[0] : next.rows.at(-1),
    );
  };
  switch (key) {
    case "ArrowLeft":
      return id(row, Math.max(0, at - 1));
    case "ArrowRight":
      return id(row, Math.min(seats.length - 1, at + 1));
    case "ArrowUp":
      return nearest(rows[row - 1]);
    case "ArrowDown":
      return nearest(rows[row + 1]);
    case "PageUp":
      return band(-1);
    case "PageDown":
      return band(1);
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
