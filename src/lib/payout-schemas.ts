import { z } from "zod";
import { mostNote, mostReference } from "@/lib/payouts";

const words = (most: number, missing: string) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(most, `Write at most ${most} characters.`);
export const settlementSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    reference: words(mostReference, "Enter the payment reference."),
  }),
  z.object({
    action: z.literal("reject"),
    note: words(mostNote, "Write a note that the host can read."),
  }),
]);
export const settlementListSchema = z
  .enum(["requested", "decided"])
  .default("requested");
export type SettlementInput = z.infer<typeof settlementSchema>;
