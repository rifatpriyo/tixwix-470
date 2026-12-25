import { z } from "zod";
import { mostInvited } from "@/lib/guests";
import { email } from "@/lib/validation";

export const inviteSchema = z.object({
  email,
  ticket_limit: z
    .number("Enter how many tickets they can buy.")
    .int("Enter a whole number.")
    .min(1, "Enter 1 or more.")
    .max(mostInvited, `Enter ${mostInvited} or less.`),
  reply_by: z.iso
    .datetime({ offset: true, error: "Enter a date and time." })
    .refine((value) => Date.parse(value) > Date.now(), {
      message: "Choose a time that is still to come.",
    }),
});
export const withdrawSchema = z.object({ action: z.literal("withdraw") });
export const invitationAnswerSchema = z.object({
  action: z.enum(["accept", "decline"]),
});
export type InviteInput = z.infer<typeof inviteSchema>;
export type InvitationAnswer = z.infer<typeof invitationAnswerSchema>["action"];
