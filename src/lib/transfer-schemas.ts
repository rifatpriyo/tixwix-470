import { z } from "zod";
import { email } from "@/lib/validation";

/** The same rule as for an account: whoever can register can be offered a ticket. */
export const offerSchema = z.object({ email });
export const transferActionSchema = z.object({
  action: z.enum(["accept", "decline", "cancel"]),
});
