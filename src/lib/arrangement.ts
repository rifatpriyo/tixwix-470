import type { Level, Seat, Section } from "@/lib/reservations";

/** How the sections of a hall stand to each other. The seat map, the 3D hall and
    the search for good seats all start here, so they cannot disagree. Lengths are
    metres along a row, from the middle line of the hall. */

export const pitch = 0.56;
export const rowDepth = 0.95;

type SeatPlace = Pick<
  Seat,
  "section" | "row_label" | "row_index" | "seat_number" | "columns" | "level"
>;
/** One section. */
export type Block = {
  name: string;
  level: Level;
  /** Which band it belongs to. */
  band: number;
  rows: number;
  columns: number;
  /** The seats that are followed by an aisle. */
  aisles: number[];
  /** How wide an aisle is. */
  aisle: number;
  left: number;
  width: number;
};
/** Sections beside each other. The next band is behind it, or one storey up. In
    a stadium it is another stand, on another side of the pitch. */
export type Band = {
  level: Level;
  rows: number;
  width: number;
  blocks: Block[];
  /** The first row counted from the front of the storey. Behind every band one
      row stays empty to walk along. */
  start: number;
};
export type Arrangement = {
  bands: Band[];
  blocks: Block[];
  /** Rows are arcs. This is the radius of the very first one. */
  radius: number;
};

/** A row of ten or more has an aisle in the middle, unless somebody decided. */
const usual = (columns: number) =>
  columns < 10 ? [] : [Math.ceil(columns / 2)];
/** What an older server leaves out. */
function guess(seats: SeatPlace[]): Section[] {
  const known = new Map<string, Section>();
  for (const { section, level } of seats)
    if (!known.has(section))
      known.set(section, {
        name: section,
        level: level ?? "floor",
        beside: false,
        aisles: null,
      });
  return [...known.values()];
}

/** `aisle` is the width of an aisle, and of the gap between two sections that
    stand beside each other. A flat map draws them narrower. In a `stadium` no
    band stands behind another, so each begins at its own first row, and rows are
    drawn straight. */
export function arrange(
  seats: SeatPlace[],
  sections: Section[] = guess(seats),
  aisle = 1.2,
  stadium = false,
): Arrangement {
  const size = new Map<string, { rows: number; columns: number }>();
  for (const { section, row_index, columns } of seats) {
    const known = size.get(section);
    size.set(section, {
      rows: Math.max(known?.rows ?? 0, row_index + 1),
      columns,
    });
  }
  const bands: Band[] = [];
  for (const { name, level, beside, aisles } of sections) {
    const { rows, columns } = size.get(name) ?? { rows: 0, columns: 0 };
    if (!rows) continue;
    let band = bands.at(-1);
    if (!band || !beside || band.level !== level) {
      const before = !stadium && band?.level === level ? band : null;
      band = {
        level,
        rows: 0,
        width: 0,
        blocks: [],
        start: before ? before.start + before.rows + 1 : 0,
      };
      bands.push(band);
    }
    const walks = (aisles ?? usual(columns))
      .filter((after) => after > 0 && after < columns)
      .toSorted((a, b) => a - b);
    const width = columns * pitch + walks.length * aisle;
    band.blocks.push({
      name,
      level,
      band: bands.length - 1,
      rows,
      columns,
      aisles: walks,
      aisle,
      left: band.width + (band.blocks.length ? aisle : 0),
      width,
    });
    band.width = band.blocks.at(-1)!.left + width;
    band.rows = Math.max(band.rows, rows);
  }
  // The middle of every band is the middle of the hall.
  for (const band of bands)
    for (const block of band.blocks) block.left -= band.width / 2;
  const reach = Math.max(0, ...bands.map(({ width }) => width / 2)) + 1.5;
  return {
    bands,
    blocks: bands.flatMap(({ blocks }) => blocks),
    // Wide halls curve less, or the ends of their rows would stand on the stage.
    radius: stadium ? 1e5 : Math.max(14, (reach * reach) / 6),
  };
}
/** The middle of a seat, along its row. */
export function along({ left, aisles, aisle }: Block, number: number) {
  return (
    left +
    (number - 0.5) * pitch +
    aisles.filter((after) => after < number).length * aisle
  );
}
/** Where people walk past a row: its ends, its aisles, and between sections. */
export function walks(band: Band, row: number) {
  const here = band.blocks.map((block) => row < block.rows);
  const found = band.blocks.flatMap((block, index) => {
    if (!here[index]) return [];
    const { aisle } = block;
    const side = (open: boolean | undefined) => (open ? aisle / 2 : 0.35);
    return [
      block.left - side(here[index - 1]),
      ...block.aisles.map((after) => along(block, after) + (pitch + aisle) / 2),
      block.left + block.width + side(here[index + 1]),
    ];
  });
  return found.filter((at, index) => !index || at - found[index - 1] > 0.01);
}
