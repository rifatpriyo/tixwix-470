/** A review by somebody who was there: "review" on screen, "rating" in the code
    and the database, because an "event review" is already an administrator's
    decision about a listing. Types and pure rules, without zod. */
export const mostCharacters = 1000;
export const mostNote = 500;
/** How many reviews an event's page shows at a time. */
export const reviewsOnPage = 10;

export type Average = { count: number; average: number | null };
export type PublicReview = {
  id: string;
  stars: number;
  body: string;
  name: string | null;
  /** Only the month is right. The day is not public. */
  created_at: string;
  edited: boolean;
};
export type EventRatings = Average & {
  /** How many gave 1, 2, 3, 4 and 5 stars. */
  spread: [number, number, number, number, number];
  organizer: Average;
  reviews: PublicReview[];
};
export type OwnRating = {
  id: string;
  stars: number;
  body: string;
  created_at: string;
  updated_at: string;
  hidden_reason: string | null;
};
export type Visit = {
  event_id: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  /** Null when the event is not public now. */
  slug: string | null;
  review: OwnRating | null;
};
export type Reason = "offensive" | "private" | "spam" | "other";
export type Decision = "keep" | "hide" | "restore";
export type CaseList = "waiting" | "hidden";
export type RatingCase = {
  id: string;
  version: number;
  stars: number;
  body: string;
  name: string | null;
  event_id: string;
  event_title: string;
  created_at: string;
  updated_at: string;
  hidden_reason: string | null;
  waiting: boolean;
  /** Since the last decision, without who sent them. */
  reports: { reason: Reason; note: string; created_at: string }[];
  /** The latest first, with the words they were about. */
  decisions: {
    action: Decision;
    note: string;
    stars: number;
    body: string;
    created_at: string;
  }[];
};

export const reasons: Record<Reason, string> = {
  offensive: "It is insulting or hateful",
  private: "It says something private about somebody",
  spam: "It is an advertisement or has nothing to do with the event",
  other: "Something else",
};

/** "4.0" and not "4", as it is the same measure everywhere. */
export const oneDecimal = (average: number) => average.toFixed(1);
export const peopleCount = (count: number) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? "person" : "people"}`;
export const starCount = (stars: number) =>
  `${stars} ${stars === 1 ? "star" : "stars"}`;
/** "4.5 out of 5 from 12 people", or null when nobody has reviewed. An organizer's
    average is from reviews: somebody can have been at two of the events. */
export const averageText = (
  { count, average }: Average,
  from: "people" | "reviews" = "people",
) =>
  count && average !== null
    ? `${oneDecimal(average)} out of 5 from ${
        from === "people"
          ? peopleCount(count)
          : `${count.toLocaleString("en-US")} ${count === 1 ? "review" : "reviews"}`
      }`
    : null;

/** Somebody can have an account without a name. */
export const authorName = (name: string | null | undefined) =>
  name || "A TixWix customer";

const month = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Dhaka",
});
export const reviewMonth = (created_at: string) =>
  month.format(new Date(created_at));

/** What is kept of a text: as it was written, without the white space around it
    and without characters that nobody can see and PostgreSQL may refuse. */
export const cleanText = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/(?![\n\t])[\p{Cc}\p{Cs}]/gu, "")
    .trim();
/** Counts as the database does. `length` counts most emoji as two. */
export const characters = (text: string) => [...cleanText(text)].length;

/** Which reviews still wait for their author, and which are written. */
export function sortVisits(visits: Visit[]) {
  return {
    waiting: visits.filter(({ review }) => !review),
    written: visits.filter(
      (visit): visit is Visit & { review: OwnRating } => !!visit.review,
    ),
  };
}

/** Whether the words are different from the ones that were last decided about. */
export const changedSinceDecision = ({
  decisions: [last],
  stars,
  body,
}: Pick<RatingCase, "decisions" | "stars" | "body">) =>
  !!last && (last.stars !== stars || last.body !== body);
