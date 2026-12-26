import { z } from "zod";
import { mostNote, mostWords, topics, type Topic } from "@/lib/complaints";

const words = (most: number, missing: string) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(most, `Write at most ${most} characters.`);
export const openComplaintSchema = z.object({
  topic: z.enum(
    Object.keys(topics) as [Topic, ...Topic[]],
    "Choose what it is about.",
  ),
  body: words(mostWords, "Write what went wrong."),
});
export const answerSchema = z.object({
  body: words(mostWords, "Write an answer."),
});
export const continueComplaintSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reply"),
    body: words(mostWords, "Write a reply."),
  }),
  z.object({ action: z.literal("solve") }),
  z.object({ action: z.literal("pass_on") }),
]);
export const decideComplaintSchema = z.object({
  outcome: z.enum(["accepted", "rejected"]),
  note: words(mostNote, "Write a note that both sides can read."),
});
export const complaintListSchema = z
  .enum(["waiting", "closed"])
  .default("waiting");
export type OpenComplaintInput = z.infer<typeof openComplaintSchema>;
export type ContinueComplaintInput = z.infer<typeof continueComplaintSchema>;
export type DecideComplaintInput = z.infer<typeof decideComplaintSchema>;
