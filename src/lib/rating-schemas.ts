import { z } from "zod";
import { idSchema } from "@/lib/checkout";
import { characters, cleanText, mostCharacters, mostNote } from "@/lib/ratings";

const text = (most: number) =>
  z
    .string()
    .refine((value) => characters(value) <= most, {
      message: `Write at most ${most} characters.`,
    })
    .transform(cleanText)
    .default("");

export const ratingSchema = z.object({
  event_id: idSchema,
  stars: z.number("Choose 1 to 5 stars.").int().min(1).max(5),
  body: text(mostCharacters),
});
export const reportRatingSchema = z.object({
  reason: z.enum(["offensive", "private", "spam", "other"], "Choose a reason."),
  note: text(mostNote),
});
export const decisionSchema = z
  .object({
    version: z.number().int().min(1).max(2147483647),
    action: z.enum(["keep", "hide", "restore"]),
    note: text(mostNote),
  })
  .superRefine(({ action, note }, context) => {
    if (action === "hide" && !note)
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "Write a reason that the author can read.",
      });
  });
export const caseListSchema = z.enum(["waiting", "hidden"]).default("waiting");
export type RatingInput = z.infer<typeof ratingSchema>;
export type ReportInput = z.infer<typeof reportRatingSchema>;
export type DecisionInput = z.infer<typeof decisionSchema>;
