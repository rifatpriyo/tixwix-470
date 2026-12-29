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
  /** Other events that it speaks about, to open them. */
  events?: { title: string; slug: string }[];
};

/** What the assistant says in the site's own words, never the model's. */
export const greeting = "Hello sir, how can I help you?";
type Words = { en: string; bn: string };
/** In Bangla for a question in Bangla letters. */
export const inLanguageOf = (question: string, words: Words) =>
  /[\u0980-\u09ff]/.test(question) ? words.bn : words.en;
export const notCovered: Words = {
  en: "Sorry sir, I do not have that information. Please ask in other words, or ask me something else.",
  bn: "দুঃখিত স্যার, এই তথ্য আমার কাছে নেই। অনুগ্রহ করে অন্যভাবে বলুন, অথবা অন্য কিছু জিজ্ঞেস করুন।",
};
export const smallTalk = {
  greeting: {
    en: greeting,
    bn: "হ্যালো স্যার, আপনাকে কীভাবে সাহায্য করতে পারি?",
  },
  thanks: {
    en: "You are welcome, sir. Is there anything else I can help you with?",
    bn: "আপনাকেও ধন্যবাদ, স্যার। আর কোনো সাহায্য লাগবে?",
  },
  goodbye: {
    en: "Goodbye sir, and enjoy your event.",
    bn: "বিদায় স্যার, আপনার অনুষ্ঠান আনন্দময় হোক।",
  },
  about_me: {
    en: "I am the TixWix assistant, sir. I am an AI, not a person. I can tell you about events, tickets, payment and refunds.",
    bn: "আমি TixWix-এর সহকারী, স্যার। আমি একটি AI, মানুষ নই। অনুষ্ঠান, টিকিট, পেমেন্ট ও রিফান্ড নিয়ে আপনাকে বলতে পারি।",
  },
} satisfies Record<string, Words>;
export type SmallTalk = keyof typeof smallTalk;
