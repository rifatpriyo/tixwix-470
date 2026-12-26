/** What a host writes for the assistant about one event. */
export const kinds = {
  faq: "Question and answer",
  guideline: "Guideline",
  rule: "Rule",
} as const;
export type Kind = keyof typeof kinds;
export type KnowledgeEntry = {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  published: boolean;
  updated_at: string;
};
export const mostEntries = 40;
export const mostTitle = 120;
export const mostBody = 1500;

export const mostQuestion = 500;
/** How many earlier messages go along with a question, and how much of each. */
export const mostEarlier = 8;
export const mostOfEarlier = 500;
export type EarlierMessage = { from: "customer" | "assistant"; text: string };
export type Suggestion = "none" | "clarify" | "complaint" | "refund";
export type AssistantAnswer = {
  /** Null when the sources do not cover the question. */
  answer: string | null;
  /** The titles of what it is based on. */
  sources: string[];
  suggestion: Suggestion;
};
