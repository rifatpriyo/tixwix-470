import { bdt } from "@/lib/events";
import { hasAisle, pitch, rowDepth } from "@/lib/hall/layout";
import type { Inventory, Seat } from "@/lib/reservations";

/** "A1", "A1 and A2", "A1, A2 and A3". */
export const listed = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export type SeatWish = {
  count: number;
  /** Look in this ticket category only. */
  category?: string | null;
  /** The most the whole group may cost, in minor units. */
  budget?: number | null;
};
export type BestSeats =
  | { seats: Seat[]; total: number }
  | {
      seats: null;
      /** Why nothing fits, in a full sentence. */
      reason: string;
      /** The largest smaller group that does fit; 0 when none does. */
      fits: number;
    };

/** Free seats next to each other in one row, one list per unbroken run. */
function freeRuns(seats: Seat[]) {
  const order = seats
    .filter((seat) => seat.available)
    .sort(
      (a, b) =>
        a.section.localeCompare(b.section) ||
        a.row_index - b.row_index ||
        a.seat_number - b.seat_number,
    );
  const runs: Seat[][] = [];
  for (const seat of order) {
    const before = runs.at(-1)?.at(-1);
    if (
      before?.section === seat.section &&
      before.row_index === seat.row_index &&
      before.seat_number + 1 === seat.seat_number
    )
      runs.at(-1)!.push(seat);
    else runs.push([seat]);
  }
  return runs;
}

/** Finds the best group of free seats next to each other in one row. Best means
    close to the centre line and to the middle rows, both measured against the
    size of the section. A group split by the aisle comes after one that is not,
    unless it stands much better. */
export function bestSeats(
  seats: Seat[],
  categories: Inventory["categories"],
  { count, category = null, budget = null }: SeatWish,
): BestSeats {
  const price = new Map(categories.map((c) => [c.id, c.price_minor]));
  const wanted = category
    ? seats.filter((seat) => seat.category_id === category)
    : seats;
  const runs = freeRuns(wanted);
  const middle = new Map<string, { row: number; half: number }>();
  for (const seat of seats) {
    const known = middle.get(seat.section);
    // Rows count from 0, so half the last index is the middle row.
    const last = Math.max(seat.row_index, (known?.row ?? 0) * 2);
    middle.set(seat.section, { row: last / 2, half: Math.max(1, last / 2) });
  }
  const cost = (group: Seat[]) =>
    group.reduce((sum, seat) => sum + (price.get(seat.category_id) ?? 0), 0);
  function score(group: Seat[]) {
    const [first, last] = [group[0], group.at(-1)!];
    const { row, half } = middle.get(first.section)!;
    const across =
      ((first.seat_number + last.seat_number) / 2 - (first.columns + 1) / 2) /
      Math.max(1, first.columns / 2);
    const along = (first.row_index - row) / half;
    const left = Math.ceil(first.columns / 2);
    const split =
      hasAisle(first.columns) &&
      first.seat_number <= left &&
      last.seat_number > left;
    // Rounded, so that two equally good groups really are equal.
    return Number((across ** 2 + along ** 2 + (split ? 0.25 : 0)).toFixed(9));
  }
  function search(size: number) {
    let found: { group: Seat[]; score: number } | null = null;
    let cheapest = Infinity;
    for (const run of runs)
      for (let start = 0; start + size <= run.length; start++) {
        const group = run.slice(start, start + size);
        const total = cost(group);
        cheapest = Math.min(cheapest, total);
        if (budget !== null && total > budget) continue;
        const points = score(group);
        // Runs are in order, so the front row and the lowest number win a tie.
        if (!found || points < found.score) found = { group, score: points };
      }
    return { found, cheapest };
  }

  const { found, cheapest } = search(count);
  if (found) return { seats: found.group, total: cost(found.group) };
  let fits = Math.min(count - 1, Math.max(0, ...runs.map((r) => r.length)));
  while (fits > 0 && !search(fits).found) fits--;

  const free = runs.reduce((sum, run) => sum + run.length, 0);
  const name = categories.find((c) => c.id === category)?.name;
  const place = name ? ` in ${name}` : "";
  const longest = Math.max(0, ...runs.map((run) => run.length));
  const reason = !free
    ? `No seats are free${place}.`
    : free < count
      ? `Only ${free} ${free === 1 ? "seat is" : "seats are"} free${place}.`
      : longest < count
        ? `No ${count} free seats${place} are next to each other. The longest row of free seats has ${longest}.`
        : count === 1
          ? `The cheapest free seat${place} costs ${bdt(cheapest)}.`
          : `${count} seats together${place} cost at least ${bdt(cheapest)}.`;
  return { seats: null, reason, fits };
}

/** One free seat in place of each seat that was taken by someone else. The same
    price comes first, then the shortest walk, then the friends' seats. */
export function nearestFree(lost: Seat[], seats: Seat[], keep: string[]) {
  const used = new Set([...keep, ...lost.map(({ id }) => id)]);
  const friends = seats.filter(({ id }) => keep.includes(id));
  const apart = (a: Seat, b: Seat) =>
    (a.section === b.section ? 0 : 100) +
    Math.hypot(
      (a.seat_number - b.seat_number) * pitch,
      (a.row_index - b.row_index) * rowDepth,
    );
  const found: Seat[] = [];
  for (const gone of lost) {
    const rank = (seat: Seat) => [
      seat.category_id === gone.category_id ? 0 : 1,
      Number(apart(seat, gone).toFixed(6)),
      friends.reduce((sum, friend) => sum + apart(seat, friend), 0),
    ];
    const [best] = seats
      .filter((seat) => seat.available && !used.has(seat.id))
      .map((seat) => ({ seat, rank: rank(seat) }))
      .sort(
        (a, b) =>
          a.rank[0] - b.rank[0] ||
          a.rank[1] - b.rank[1] ||
          a.rank[2] - b.rank[2],
      );
    if (!best) break;
    used.add(best.seat.id);
    found.push(best.seat);
  }
  return found;
}
