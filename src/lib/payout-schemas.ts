import { z } from "zod";
import { mostNote } from "@/lib/payouts";

const words = (most: number, missing: string) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(most, `Write at most ${most} characters.`);
export const settlementSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({
    action: z.literal("reject"),
    note: words(mostNote, "Write a note that the host can read."),
  }),
]);
/** A whole number has no place in a name either, so nobody leaves one here. */
const name = (least: number, most: number, missing: string) =>
  z
    .string(missing)
    .trim()
    .min(least, missing)
    .max(most, `Write at most ${most} characters.`)
    .refine(
      (text) => !/([0-9][ -]?){5}/.test(text),
      "Leave the number out. We only keep its last 4 digits.",
    );
export const payoutAccountSchema = z.object({
  kind: z.enum(["bank", "wallet"], "Choose a bank account or a mobile wallet."),
  holder: name(2, 100, "Enter the name of the account's holder."),
  provider: name(2, 80, "Enter the name of the bank or wallet."),
  last4: z
    .string("Enter the last 4 digits.")
    .trim()
    .regex(/^[0-9]{4}$/, "Enter only the last 4 digits."),
});
export const payoutRequestSchema = z.object({
  /** What the page showed. Null where the database has no payout accounts. */
  amount_minor: z.number().int().positive().nullable().default(null),
});
export const settlementListSchema = z
  .enum(["requested", "decided"])
  .default("requested");
export type SettlementInput = z.infer<typeof settlementSchema>;
