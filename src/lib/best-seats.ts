import { along, arrange, pitch, rowDepth } from "@/lib/arrangement";
import { bdt } from "@/lib/events";
import type { Inventory, Seat, Section } from "@/lib/reservations";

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
  /** At least one of the seats must be an accessible one. */
  accessible?: boolean;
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

/** Free seats next to each other in one row of one section, one list per
    unbroken run. `places` puts the sections in their order. */
function freeRuns(seats: Seat[], places: string[]) {
  const order = seats
    .filter((seat) => seat.available)
    .sort(
      (a, b) =>
        places.indexOf(a.section) - places.indexOf(b.section) ||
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
    close to the centre line of the hall and to the middle rows of its storey. A
    group split by an aisle comes after one that is not, and the balcony after the
    floor, unless they stand much better. Accessible seats stay free for people
    who need them: they are offered when asked for, or when nothing else fits. In
    a stadium every stand has a middle of its own. */
export function bestSeats(
  seats: Seat[],
  categories: Inventory["categories"],
  { count, category = null, budget = null, accessible = false }: SeatWish,
  sections?: Section[],
  stadium = false,
): BestSeats {
  const price = new Map(categories.map((c) => [c.id, c.price_minor]));
  const wanted = category
    ? seats.filter((seat) => seat.category_id === category)
    : seats;
  // Without the width of the aisles, places are counted in seats.
  const { bands, blocks } = arrange(seats, sections, 0, stadium);
  const places = blocks.map(({ name }) => name);
  const block = new Map(blocks.map((one) => [one.name, one]));
  const all = freeRuns(wanted, places);
  const plain = freeRuns(
    wanted.filter((seat) => !seat.accessible),
    places,
  );
  const rowsOn = (level: string) =>
    Math.max(
      ...bands
        .filter((band) => band.level === level)
        .map(({ start, rows }) => start + rows),
    );
  const depth = { floor: rowsOn("floor"), balcony: rowsOn("balcony") };
  const cost = (group: Seat[]) =>
    group.reduce((sum, seat) => sum + (price.get(seat.category_id) ?? 0), 0);
  function score(group: Seat[]) {
    const [first, last] = [group[0], group.at(-1)!];
    const own = block.get(first.section)!;
    const band = bands[own.band];
    const across =
      (along(own, first.seat_number) + along(own, last.seat_number)) /
      2 /
      Math.max(pitch, band.width / 2);
    // Rows count from 0, so half the last index is the middle row.
    const middle = ((stadium ? band.rows : depth[own.level]) - 1) / 2;
    const back = (band.start + first.row_index - middle) / Math.max(1, middle);
    const split = own.aisles.some(
      (after) => first.seat_number <= after && last.seat_number > after,
    );
    // Rounded, so that two equally good groups really are equal.
    return Number(
      (
        across ** 2 +
        back ** 2 +
        (split ? 0.25 : 0) +
        (own.level === "balcony" ? 0.5 : 0)
      ).toFixed(9),
    );
  }
  function search(size: number) {
    const first = accessible ? null : searchIn(plain, size);
    return first?.found ? first : searchIn(all, size);
  }
  function searchIn(runs: Seat[][], size: number) {
    let found: { group: Seat[]; score: number } | null = null;
    let cheapest = Infinity;
    for (const run of runs)
      for (let start = 0; start + size <= run.length; start++) {
        const group = run.slice(start, start + size);
        if (accessible && !group.some((seat) => seat.accessible)) continue;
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
  const runs = all;
  let fits = Math.min(count - 1, Math.max(0, ...runs.map((r) => r.length)));
  while (fits > 0 && !search(fits).found) fits--;

  const free = runs.reduce((sum, run) => sum + run.length, 0);
  const name = categories.find((c) => c.id === category)?.name;
  const place = name ? ` in ${name}` : "";
  const longest = Math.max(0, ...runs.map((run) => run.length));
  const reason = !free
    ? `No seats are free${place}.`
    : accessible && !wanted.some((seat) => seat.available && seat.accessible)
      ? `No accessible seats are free${place}.`
      : free < count
        ? `Only ${free} ${free === 1 ? "seat is" : "seats are"} free${place}.`
        : accessible && cheapest === Infinity
          ? `No ${count} free seats${place} are next to each other with an accessible one among them.`
          : longest < count
            ? `No ${count} free seats${place} are next to each other. The longest row of free seats has ${longest}.`
            : count === 1
              ? `The cheapest free seat${place} costs ${bdt(cheapest)}.`
              : `${count} seats together${place} cost at least ${bdt(cheapest)}.`;
  return { seats: null, reason, fits };
}

/** One free seat in place of each seat that was taken by someone else. The same
    price comes first, then a seat as accessible as the one that is gone, then the
    same section, the same storey and the shortest walk, then the friends' seats. */
export function nearestFree(
  lost: Seat[],
  seats: Seat[],
  keep: string[],
  sections?: Section[],
  stadium = false,
) {
  const used = new Set([...keep, ...lost.map(({ id }) => id)]);
  const friends = seats.filter(({ id }) => keep.includes(id));
  const { bands, blocks } = arrange(seats, sections, 0, stadium);
  const block = new Map(blocks.map((one) => [one.name, one]));
  const apart = (a: Seat, b: Seat) => {
    const [here, there] = [block.get(a.section)!, block.get(b.section)!];
    return (
      (here === there ? 0 : here.level === there.level ? 100 : 200) +
      // Another stand is on another side of the pitch.
      (stadium && here.band !== there.band ? 400 : 0) +
      Math.hypot(
        along(here, a.seat_number) - along(there, b.seat_number),
        (bands[here.band].start +
          a.row_index -
          bands[there.band].start -
          b.row_index) *
          rowDepth,
      )
    );
  };
  const found: Seat[] = [];
  for (const gone of lost) {
    const rank = (seat: Seat) => [
      seat.category_id === gone.category_id ? 0 : 1,
      !seat.accessible === !gone.accessible ? 0 : 1,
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
          a.rank[2] - b.rank[2] ||
          a.rank[3] - b.rank[3],
      );
    if (!best) break;
    used.add(best.seat.id);
    found.push(best.seat);
  }
  return found;
}
