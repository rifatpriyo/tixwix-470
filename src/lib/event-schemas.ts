import { z } from "zod";
import { categories, visibilities } from "./events";

// Apart from events.ts, because the header of every page uses that file and
// should not bring this library along.
const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
    schema.nullable(),
  );
const localTime = z
  .string()
  .refine(
    (v) =>
      !v ||
      (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) &&
        Number.isFinite(Date.parse(`${v}+06:00`)) &&
        new Date(Date.parse(`${v}+06:00`) + 21600000)
          .toISOString()
          .slice(0, 16) === v),
    "Enter a valid Dhaka date and time.",
  );
const price = optionalNumber(
  z
    .number()
    .finite()
    .min(0)
    .max(10000000)
    .refine(
      (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001,
      "Use at most two decimal places.",
    ),
);
const capacity = optionalNumber(z.number().int().positive().max(10000000));
const follows = "End time must follow start time.";
/** A row without an id is new. */
const rowId = z
  .union([z.uuid(), z.literal(""), z.null()])
  .transform((v) => v || null);
const showtime = z
  .object({
    id: rowId,
    starts_at: localTime,
    ends_at: localTime,
  })
  .refine((v) => !v.starts_at || !v.ends_at || v.ends_at > v.starts_at, {
    path: ["ends_at"],
    message: follows,
  });
const ticketType = z
  .object({
    id: rowId,
    name: z.string().trim().max(100),
    price,
    capacity,
    sale_starts_at: localTime,
    sale_ends_at: localTime,
  })
  .refine(
    (v) =>
      !v.sale_starts_at || !v.sale_ends_at || v.sale_ends_at > v.sale_starts_at,
    { path: ["sale_ends_at"], message: "The sale must end after it starts." },
  );
export const draftSchema = z
  .object({
    title: z.string().trim().max(160),
    description: z.string().trim().max(8000),
    category: z.union([z.enum(categories), z.literal("")]),
    venue_name: z.string().trim().max(160),
    address: z.string().trim().max(500),
    city: z.string().trim().max(100),
    starts_at: localTime,
    ends_at: localTime,
    ticket_name: z.string().trim().max(100),
    price,
    capacity,
    /** Left out where the database cannot keep it, or to change nothing. */
    visibility: z.enum(visibilities).optional(),
    /** Left out for the same reasons. The lists are all that an event has: what
        is missing is removed. The database counts them, and says how many. */
    hall: z.string().trim().max(100).optional(),
    customer_limit: z
      .union([z.string(), z.number(), z.null()])
      .transform((v) => (v === "" || v === null ? null : Number(v)))
      .refine(
        (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 20),
        "Enter a number from 1 to 20, or nothing.",
      )
      .optional(),
    sessions: z.array(showtime).min(1).max(100).optional(),
    tickets: z.array(ticketType).min(1).max(100).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.starts_at && v.ends_at && v.ends_at <= v.starts_at)
      ctx.addIssue({
        code: "custom",
        path: ["ends_at"],
        message: follows,
      });
  });
export const submissionSchema = draftSchema.superRefine((v, ctx) => {
  const need = (value: unknown, ...path: (string | number)[]) => {
    if (value === "" || value === null)
      ctx.addIssue({
        code: "custom",
        path,
        message: "Required before submitting for review.",
      });
  };
  for (const key of [
    "title",
    "description",
    "category",
    "venue_name",
    "address",
    "city",
  ] as const)
    need(v[key], key);
  if (v.sessions)
    v.sessions.forEach((row, n) => {
      need(row.starts_at, "sessions", n, "starts_at");
      need(row.ends_at, "sessions", n, "ends_at");
    });
  else for (const key of ["starts_at", "ends_at"] as const) need(v[key], key);
  if (v.tickets)
    v.tickets.forEach((row, n) => {
      for (const key of ["name", "price", "capacity"] as const)
        need(row[key], "tickets", n, key);
    });
  else
    for (const key of ["ticket_name", "price", "capacity"] as const)
      need(v[key], key);
});
export const versionSchema = z.number().int().positive();
const cataloguePrice = optionalNumber(z.number().finite().min(0).max(10000000));
export const catalogueSchema = z
  .object({
    q: z.string().trim().max(160).default(""),
    category: z.union([z.enum(categories), z.literal("")]).default(""),
    location: z.string().trim().max(100).default(""),
    date: z
      .string()
      .default("")
      .refine(
        (v) =>
          !v ||
          (/^\d{4}-\d{2}-\d{2}$/.test(v) &&
            Number.isFinite(Date.parse(v)) &&
            new Date(v).toISOString().slice(0, 10) === v),
        "Enter a valid date.",
      ),
    when: z.enum(["today", "weekend", "week", ""]).default(""),
    /** Whole prices in BDT, as people type them. */
    min: cataloguePrice,
    max: cataloguePrice,
    available: z
      .enum(["1", ""])
      .default("")
      .transform((v) => v === "1"),
    sort: z.enum(["soonest", "price", "newest"]).default("soonest"),
    page: z.coerce.number().int().min(1).max(1000).default(1),
  })
  .refine((v) => v.min === null || v.max === null || v.min <= v.max, {
    path: ["max"],
    message: "The highest price must not be below the lowest.",
  });
