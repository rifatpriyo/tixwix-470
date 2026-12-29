import { z } from "zod";
import {
  kinds,
  mostBody,
  mostEarlier,
  mostOfEarlier,
  mostQuestion,
  mostTitle,
  smallTalk,
  type Kind,
  type SmallTalk,
} from "@/lib/assistant";

const words = (most: number, missing: string) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(most, `Write at most ${most} characters.`);

export const saveKnowledgeSchema = z.object({
  /** Null for a new entry. */
  id: z.uuid().nullable(),
  kind: z.enum(Object.keys(kinds) as [Kind, ...Kind[]], "Choose a kind."),
  title: words(mostTitle, "Write a title."),
  body: words(mostBody, "Write a text."),
  published: z.boolean(),
});
export type KnowledgeInput = z.infer<typeof saveKnowledgeSchema>;
export const deleteKnowledgeSchema = z.object({ action: z.literal("delete") });

export const questionSchema = z.object({
  question: words(mostQuestion, "Write a question."),
  earlier: z
    .array(
      z.object({
        from: z.enum(["customer", "assistant"]),
        text: z.string().max(mostOfEarlier),
      }),
    )
    .max(mostEarlier)
    .default([]),
  /** The visitor's own booking, on its page. */
  booking: z.uuid().nullable().default(null),
});
export type QuestionInput = z.infer<typeof questionSchema>;

/** What the model has to answer with. Only the text decides whether an answer
    is usable: the rest is made harmless. */
export const replySchema = z.object({
  answer: z.string().trim().min(1).max(4000),
  sources: z.array(z.unknown()).catch([]),
  suggestion: z
    .enum([
      "none",
      "clarify",
      "complaint",
      "refund",
      ...(Object.keys(smallTalk) as SmallTalk[]),
    ])
    .catch("none"),
});
