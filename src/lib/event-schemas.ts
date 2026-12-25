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
    price: optionalNumber(
      z
        .number()
        .finite()
        .min(0)
        .max(10000000)
        .refine(
          (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001,
          "Use at most two decimal places.",
        ),
    ),
    capacity: optionalNumber(z.number().int().positive().max(10000000)),
    /** Left out where the database cannot keep it, or to change nothing. */
    visibility: z.enum(visibilities).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.starts_at && v.ends_at && v.ends_at <= v.starts_at)
      ctx.addIssue({
        code: "custom",
        path: ["ends_at"],
        message: "End time must follow start time.",
      });
  });
export const submissionSchema = draftSchema.superRefine((v, ctx) => {
  for (const key of [
    "title",
    "description",
    "category",
    "venue_name",
    "address",
    "city",
    "starts_at",
    "ends_at",
    "ticket_name",
  ] as const)
    if (!v[key])
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: "Required before submitting for review.",
      });
  for (const key of ["price", "capacity"] as const)
    if (v[key] === null)
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: "Required before submitting for review.",
      });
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
