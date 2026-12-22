import { z } from "zod";
import { roomKinds, type RoomKind } from "@/lib/hall/layout";
import type { Level, Seat, Section } from "@/lib/reservations";

/** What the seating editor knows about a hall. No React and no requests here.
    The database checks everything again in `save_seating` and has the last word. */

/** The same numbers as in `save_seating`. */
export const hallLimits = {
  seats: 600,
  sections: 8,
  prices: 8,
  rows: 26,
  columns: 40,
  aisles: 6,
  /** Seats from one wall to the other, over sections beside each other. */
  across: 48,
  /** Rows behind each other, by level. */
  deep: { floor: 30, balcony: 12 },
};

const count = (low: number, high: number) =>
  z.number().int().min(low).max(high);
const labels = z.array(z.string().max(4)).max(hallLimits.seats).default([]);
/** The body that saves a hall. It checks the shape; `save_seating` checks the
    rules and says in words what is wrong. */
export const layoutSchema = z.object({
  version: count(1, 2 ** 31 - 1),
  layout: z.object({
    /** Null follows the event's category. */
    room: z.enum(roomKinds).nullable().default(null),
    categories: z
      .array(
        z.object({
          /** Null makes a new ticket category. */
          id: z.uuid().nullable().default(null),
          name: z.string().trim().max(100),
          price_minor: count(0, 1_000_000_000),
        }),
      )
      .min(1)
      .max(hallLimits.prices),
    sections: z
      .array(
        z.object({
          name: z.string().trim().max(40),
          /** The place of its price in `categories`, from 0. */
          category: count(0, hallLimits.prices - 1),
          level: z.enum(["floor", "balcony"]).default("floor"),
          beside: z.boolean().default(false),
          rows: count(1, hallLimits.rows),
          columns: count(1, hallLimits.columns),
          aisles: z
            .array(count(1, hallLimits.columns))
            .max(hallLimits.aisles)
            .default([]),
          accessible: labels,
          blocked: labels,
        }),
      )
      .min(1)
      .max(hallLimits.sections),
  }),
});
export type LayoutInput = z.infer<typeof layoutSchema>;

export type PlannedPrice = {
  /** The event's ticket category, or null for one that does not exist yet. */
  id: string | null;
  name: string;
  /** Taka, as people type them. */
  price: string;
};
export type PlannedSection = {
  name: string;
  /** Which price, counted from 0. */
  price: number;
  level: Level;
  beside: boolean;
  rows: number;
  columns: number;
  aisles: number[];
  /** Labels such as "C4". */
  accessible: string[];
  blocked: string[];
};
export type HallPlan = {
  /** Null follows the event's category. */
  room: RoomKind | null;
  prices: PlannedPrice[];
  sections: PlannedSection[];
};
/** What `seating_layout` and `save_seating` answer. */
export type SeatingLayout = {
  event_id: string;
  version: number;
  room: RoomKind | null;
  preview: RoomKind;
  /** Somebody has held or booked a seat, so the hall stays as it is. */
  locked: boolean;
  categories: {
    id: string;
    name: string;
    price_minor: number | null;
    kind: "numbered" | "general_admission";
    capacity: number | null;
  }[];
  sections: {
    name: string;
    category_id: string;
    level: Level;
    beside: boolean;
    rows: number;
    columns: number;
    aisles: number[] | null;
    accessible: string[];
    blocked: string[];
  }[];
};

export const rowLetter = (row: number) => String.fromCharCode(65 + row);
/** One aisle in the middle of rows of ten or more. */
export const usualAisles = (columns: number) =>
  columns < 10 ? [] : [Math.ceil(columns / 2)];
/** This many aisles at even distances. */
export const evenAisles = (columns: number, count: number) =>
  [
    ...new Set(
      Array.from({ length: count }, (_, i) =>
        Math.round((columns * (i + 1)) / (count + 1)),
      ),
    ),
  ].filter((after) => after > 0 && after < columns);

export const section = (
  name: string,
  rows: number,
  columns: number,
  more: Partial<PlannedSection> = {},
): PlannedSection => ({
  name,
  price: 0,
  level: "floor",
  beside: false,
  rows,
  columns,
  aisles: usualAisles(columns),
  accessible: [],
  blocked: [],
  ...more,
});

/** Takes away what no longer fits after a section became smaller. */
export function trimmed(one: PlannedSection): PlannedSection {
  const fits = (label: string) =>
    label.charCodeAt(0) - 64 <= one.rows &&
    Number(label.slice(1)) <= one.columns;
  return {
    ...one,
    aisles: one.aisles.filter((after) => after < one.columns),
    accessible: one.accessible.filter(fits),
    blocked: one.blocked.filter(fits),
  };
}
export const seatCount = (plan: HallPlan) =>
  plan.sections.reduce((sum, { rows, columns }) => sum + rows * columns, 0);
/** Seats for sale at each price. */
export const capacities = ({ prices, sections }: HallPlan) =>
  prices.map((_, index) =>
    sections
      .filter(({ price }) => price === index)
      .reduce((n, s) => n + s.rows * s.columns - s.blocked.length, 0),
  );
/** The plan with only the prices that a section has. */
export function usedPrices(plan: HallPlan): HallPlan {
  const used = plan.prices
    .map((_, index) => index)
    .filter((index) => plan.sections.some(({ price }) => price === index));
  return {
    ...plan,
    prices: used.map((index) => plan.prices[index]),
    sections: plan.sections.map((one) => ({
      ...one,
      price: used.indexOf(one.price),
    })),
  };
}

/** Puts the balcony behind the floor and lets nothing stand beside a section on
    another level. Everything else stays in the order it had. */
export function ordered(sections: PlannedSection[]): PlannedSection[] {
  const on = (level: Level) => sections.filter((one) => one.level === level);
  return [...on("floor"), ...on("balcony")].map((one, index, all) =>
    one.beside && all[index - 1]?.level !== one.level
      ? { ...one, beside: false }
      : one,
  );
}
/** Marks a seat of `seatsOf` as accessible or blocked, or takes that mark away
    again. A seat is never both. */
export function marked(
  plan: HallPlan,
  seat: string,
  mark: "accessible" | "blocked",
): HallPlan {
  const [at, label] = seat.split("-");
  const without = (list: string[]) => list.filter((one) => one !== label);
  return {
    ...plan,
    sections: plan.sections.map((one, index) => {
      if (index !== Number(at)) return one;
      const other = mark === "accessible" ? "blocked" : "accessible";
      return {
        ...one,
        [mark]: one[mark].includes(label)
          ? without(one[mark])
          : [...one[mark], label],
        [other]: without(one[other]),
      };
    }),
  };
}
/** "5, 15" as aisles that rows of this length can have. */
export const readAisles = (text: string, columns: number) =>
  [...new Set((text.match(/\d+/g) ?? []).map(Number))]
    .filter((after) => after > 0 && after < columns)
    .sort((a, b) => a - b)
    .slice(0, hallLimits.aisles);

/** Stands for the id of a price, also before it has one. */
export const priceKey = (prices: PlannedPrice[], index: number) =>
  prices[index]?.id ?? `new-${index}`;
/** The seats and sections as a buyer's browser would get them. */
export function seatsOf({
  prices,
  sections,
}: Pick<HallPlan, "prices" | "sections">): {
  seats: Seat[];
  sections: Section[];
} {
  // Two sections can have one name while somebody is still typing.
  const names = sections.map(({ name }, index) => {
    const own = name.trim() || `Section ${index + 1}`;
    const taken = sections
      .slice(0, index)
      .some((one) => one.name.trim().toLowerCase() === own.toLowerCase());
    return taken ? `${own} (${index + 1})` : own;
  });
  return {
    sections: sections.map(({ level, beside, aisles }, index) => ({
      name: names[index],
      level,
      beside,
      aisles,
    })),
    seats: sections.flatMap((one, index) => {
      const [accessible, blocked] = [
        new Set(one.accessible),
        new Set(one.blocked),
      ];
      return Array.from({ length: one.rows * one.columns }, (_, at): Seat => {
        const row = Math.floor(at / one.columns);
        const number = (at % one.columns) + 1;
        const label = `${rowLetter(row)}${number}`;
        return {
          id: `${index}-${label}`,
          category_id: priceKey(prices, one.price),
          section: names[index],
          row_label: rowLetter(row),
          row_index: row,
          seat_number: number,
          columns: one.columns,
          label,
          available: !blocked.has(label),
          ...(one.level === "balcony" && { level: one.level }),
          ...(accessible.has(label) && { accessible: true }),
          ...(blocked.has(label) && { blocked: true }),
        };
      });
    }),
  };
}

/** The plan of a saved hall. An event without numbered seats starts with one
    small section. */
export function planOf(saved: SeatingLayout): HallPlan {
  return {
    room: saved.room,
    prices: saved.categories.map(({ id, name, price_minor }) => ({
      id,
      name,
      price: price_minor === null ? "" : String(price_minor / 100),
    })),
    sections: saved.sections.length
      ? saved.sections.map(({ category_id, aisles, ...one }) => ({
          ...one,
          price: saved.categories.findIndex(({ id }) => id === category_id),
          aisles: aisles ?? usualAisles(one.columns),
        }))
      : [section("Main", 4, 6)],
  };
}
/** What makes two plans the same hall. The first price belongs to the event
    editor, so a change there is no change of the hall. */
export const planKey = ({ room, prices, sections }: HallPlan) =>
  JSON.stringify([
    room,
    prices.map(({ id, name, price }, index) =>
      index ? [id, name.trim(), minor(price)] : id,
    ),
    sections.map((one) => [
      one.name.trim(),
      one.price,
      one.level,
      one.beside,
      one.rows,
      one.columns,
      one.aisles,
      [...one.accessible].sort(),
      [...one.blocked].sort(),
    ]),
  ]);
/** A plan as this browser tab remembers it. */
export const planSchema = z.object({
  room: z.enum(roomKinds).nullable(),
  prices: z
    .array(
      z.object({
        id: z.string().nullable(),
        name: z.string(),
        price: z.string(),
      }),
    )
    .min(1)
    .max(hallLimits.prices),
  sections: z
    .array(
      z.object({
        name: z.string(),
        price: count(0, hallLimits.prices - 1),
        level: z.enum(["floor", "balcony"]),
        beside: z.boolean(),
        rows: count(1, hallLimits.rows),
        columns: count(1, hallLimits.columns),
        aisles: z.array(z.number()),
        accessible: z.array(z.string()),
        blocked: z.array(z.string()),
      }),
    )
    .min(1)
    .max(hallLimits.sections),
});
/** Taka as typed, in minor units, or null when it is not an amount. */
export const minor = (price: string) =>
  /^\d{1,8}(\.\d{1,2})?$/.test(price.trim())
    ? Math.round(Number(price) * 100)
    : null;
/** What `save_seating` takes. */
export function layoutBody(plan: HallPlan) {
  const { room, prices, sections } = usedPrices(plan);
  return {
    room,
    categories: prices.map(({ id, name, price }) => ({
      id,
      name: name.trim(),
      price_minor: minor(price),
    })),
    sections: sections.map(({ price, name, ...one }) => ({
      ...one,
      name: name.trim(),
      category: price,
    })),
  };
}

/** What keeps this hall from being drawn: it is too large, or hangs in the air. */
export function sizeProblems(plan: HallPlan): string[] {
  const { sections } = plan;
  const found: string[] = [];
  const total = seatCount(plan);
  if (total > hallLimits.seats)
    found.push(
      `This hall has ${total} seats. The most is ${hallLimits.seats}.`,
    );
  let across = 0;
  let band = 0;
  let deep = 0;
  sections.forEach((one, index) => {
    const before = sections[index - 1];
    if (one.beside) {
      across += one.columns;
      deep += Math.max(0, one.rows - band);
      band = Math.max(band, one.rows);
    } else {
      across = one.columns;
      if (before?.level !== one.level) deep = 0;
      deep += one.rows;
      band = one.rows;
    }
    // Said once, for the section that no longer fits.
    if (across > hallLimits.across && across - one.columns <= hallLimits.across)
      found.push(
        `${one.name} does not fit beside the others: ${hallLimits.across} seats is the most from wall to wall.`,
      );
    const most = hallLimits.deep[one.level];
    if (deep > most && deep - one.rows <= most)
      found.push(
        `${one.name} does not fit behind the others: ${most} rows is the most on the ${one.level}.`,
      );
  });
  if (sections[0]?.level === "balcony")
    found.push("A balcony needs a section on the floor below it.");
  return found;
}
/** What stands in the way of saving, in the order a host would mend it. */
export function planProblems(plan: HallPlan): string[] {
  const { prices, sections } = usedPrices(plan);
  const found = sizeProblems(plan);
  const twice = (names: string[]) => {
    const seen = new Set<string>();
    return names
      .map((name) => name.trim().toLowerCase())
      .find((name) => name && (seen.has(name) || !seen.add(name)));
  };
  if (sections.some(({ name }) => !name.trim()))
    found.push("Give every section a name.");
  if (twice(sections.map(({ name }) => name)))
    found.push("Give every section its own name.");
  if (prices.some(({ name }) => !name.trim()))
    found.push("Give every price a name.");
  if (twice(prices.map(({ name }) => name)))
    found.push("Give every price its own name.");
  for (const { name, price } of prices)
    if (name.trim() && minor(price) === null)
      found.push(`Set a price for ${name.trim()}. 0 makes it free.`);
  capacities({ ...plan, prices, sections }).forEach((seats, index) => {
    if (!seats)
      found.push(
        `Every seat at ${prices[index].name.trim() || "one price"} is blocked. Leave at least one for sale.`,
      );
  });
  return found;
}

/** Halls to start from. The first price is the event's own ticket category. */
export const templates: {
  key: string;
  name: string;
  about: string;
  room: RoomKind;
  /** Names of prices after the first. */
  prices: string[];
  sections: PlannedSection[];
}[] = [
  {
    key: "club",
    name: "Small club",
    about: "Two short sections close to a low stage",
    room: "comedy",
    prices: [],
    sections: [
      section("Front", 3, 10, { accessible: ["A1", "A10"] }),
      section("Back", 4, 12),
    ],
  },
  {
    key: "theatre",
    name: "Theatre with balcony",
    about: "Stalls with two aisles and a balcony behind them",
    room: "auditorium",
    prices: ["Balcony seat"],
    sections: [
      section("Stalls", 14, 20, {
        aisles: [5, 15],
        accessible: ["A1", "A2", "A19", "A20"],
      }),
      section("Balcony", 6, 20, { price: 1, level: "balcony" }),
    ],
  },
  {
    key: "cinema",
    name: "Cinema",
    about: "Regular rows, and premium rows further back",
    room: "cinema",
    prices: ["Premium seat"],
    sections: [
      section("Regular", 6, 16, {
        aisles: [4, 12],
        accessible: ["A1", "A16"],
      }),
      section("Premium", 4, 16, { price: 1, aisles: [4, 12] }),
    ],
  },
  {
    key: "stand",
    name: "Sports stand",
    about: "Three blocks side by side along the pitch",
    room: "sports",
    prices: ["Side seat"],
    sections: [
      section("West", 12, 12, { price: 1, aisles: [] }),
      section("Centre", 12, 16, {
        beside: true,
        aisles: [8],
        accessible: ["A1", "A16"],
      }),
      section("East", 12, 12, { price: 1, beside: true, aisles: [] }),
    ],
  },
];
/** A price that the event has under the same name keeps its amount. */
export function fromTemplate(
  key: string,
  [first, ...others]: PlannedPrice[],
): HallPlan | null {
  const found = templates.find((one) => one.key === key);
  if (!found) return null;
  return {
    room: found.room,
    prices: [
      first,
      ...found.prices.map(
        (name) =>
          others.find((one) => one.name === name) ?? {
            id: null,
            name,
            price: "",
          },
      ),
    ],
    sections: structuredClone(found.sections),
  };
}
