import { z } from "zod";
import { idSchema } from "@/lib/checkout";
import { daysIn, longestPeriod } from "@/lib/reports";

/** A form sends an empty text for "All events" and for a date left alone. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => value || null, schema.nullable());
const date = z.iso
  .date()
  .refine((value) => value >= "2000" && value < "3000", "Choose a real date.");

/** What a report is about, from an address. Without dates it is up to the caller. */
export const reportSchema = z
  .object({
    event: optional(idSchema),
    session: optional(idSchema),
    from: optional(date),
    to: optional(date),
  })
  .superRefine(({ event, session, from, to }, context) => {
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message });
    if (session && !event) refuse("session", "Choose the event first.");
    if (!from !== !to) refuse(from ? "to" : "from", "Choose both dates.");
    if (!from || !to) return;
    if (from > to) refuse("to", "The last day must not be before the first.");
    else if (daysIn({ from, to }) > longestPeriod)
      refuse("to", `Choose at most ${longestPeriod} days.`);
  });
export type ReportQuery = z.infer<typeof reportSchema>;

/** The same from the address of a page, which people type, keep and send. Dates
    that do not work are left out and `corrected` says so. Null when the event is
    not even an id. */
export function readReportAddress(params: Record<string, unknown>) {
  const event = optional(idSchema).safeParse(params.event);
  if (!event.success) return null;
  const session = event.data
    ? (optional(idSchema).safeParse(params.session).data ?? null)
    : null;
  const { from, to } = params;
  const dates = reportSchema.safeParse({ from, to });
  return {
    query: {
      event: event.data,
      session,
      from: dates.data?.from ?? null,
      to: dates.data?.to ?? null,
    } satisfies ReportQuery,
    corrected: !dates.success,
  };
}
