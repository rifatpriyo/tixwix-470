import type {
  RatingCase,
  EventRatings,
  OwnRating,
  PublicReview,
  Visit,
} from "@/lib/ratings";
import { labEvents, labId } from "./fixtures";

const day = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();

const written: [stars: number, body: string, name: string | null][] = [
  [
    5,
    "The sound was clear up to the last row, and it started on time.",
    "Nusrat Jahan",
  ],
  [
    4,
    "খুব ভালো লেগেছে। গানগুলো পুরোনো দিনের কথা মনে করিয়ে দিল।\n\nতবে হলের ভেতরে একটু গরম ছিল।",
    "আরিফ হোসেন",
  ],
  [5, "", "Bela Roy"],
  [2, "Too loud for me. We left at the interval.", null],
  [
    4,
    "Good seats, friendly people at the door.\nBring a jacket: the hall is cold.",
    "Tahmid",
  ],
  [
    5,
    "🎶🎶🎶",
    "S. M. Rakibul Hasan Chowdhury of the Dhanmondi Reading Circle",
  ],
  [1, "Loooooooooong".padEnd(400, "o") + "ng queue.", "Farhan"],
  [3, "عرض جميل لكن الصوت كان مرتفعًا جدًا.", "ليلى"],
  [5, "<b>Best night of the year</b> & I would go again.", "Mitu"],
  [4, "The balcony is worth it.", "Sadia Islam"],
  [5, "Second time here.", "Rafi"],
];
const review = (index: number): PublicReview => {
  const [stars, body, name] = written[index % written.length];
  return {
    id: labId(20, index),
    stars,
    body,
    name,
    created_at: ago(index * 9),
    edited: index % 4 === 1,
  };
};
export type LabReviews = "many" | "one" | "organizer" | "last";
/** Eleven reviews on a page: the last one says that there is a next page. */
export function labRatings(kind: LabReviews): EventRatings {
  const organizer = { count: 1289, average: 4.2 };
  if (kind === "one")
    return {
      count: 1,
      average: 4,
      spread: [0, 0, 0, 1, 0],
      organizer: { count: 1, average: 4 },
      reviews: [review(1)],
    };
  if (kind === "organizer")
    return {
      count: 0,
      average: null,
      spread: [0, 0, 0, 0, 0],
      organizer,
      reviews: [],
    };
  return {
    count: 214,
    average: 4.3,
    spread: [9, 11, 18, 47, 129],
    organizer,
    reviews:
      kind === "last"
        ? [review(4), review(5)]
        : written.map((_, index) => review(index)),
  };
}

const own = (stars: number, body: string, hidden: string | null = null) =>
  ({
    id: labId(20, 50 + stars),
    stars,
    body,
    created_at: ago(20),
    updated_at: ago(12),
    hidden_reason: hidden,
  }) satisfies OwnRating;
const been = (
  index: number,
  days: number,
  review: OwnRating | null,
  change: Partial<Visit> = {},
): Visit => {
  const event = labEvents()[index];
  return {
    event_id: event.id,
    event_title: event.title,
    venue_name: event.venue?.name ?? "",
    starts_at: ago(days),
    slug: event.slug,
    review,
    ...change,
  };
};
/** Events that Nusrat went to: two to review, and three reviewed. */
export const labVisits = () => [
  been(0, 1, null),
  been(1, 9, null),
  been(2, 21, own(5, "Funny from the first minute to the last.")),
  been(
    3,
    40,
    own(
      1,
      "The man at the door is an idiot.",
      "Please say what went wrong without insulting anybody.",
    ),
  ),
  been(4, 70, own(3, ""), { slug: null }),
];

/** The reader's own review on the lab's event page, the one of 2 stars. */
export const ownInLab = (): Visit => ({
  ...been(4, 9, { ...own(2, ""), id: labId(20, 3) }),
});

/** Four that wait: plain, changed after it was kept, hidden and improved, and
    one whose author changes it while it is read. And one that is only hidden. */
export function labCases(): RatingCase[] {
  const about = (index: number, event = 0) => {
    const { id, title } = labEvents()[event];
    return { id: labId(21, index), event_id: id, event_title: title };
  };
  const plain = {
    hidden_reason: null,
    waiting: true,
    decisions: [],
    created_at: ago(9),
    updated_at: ago(9),
  };
  return [
    {
      ...plain,
      ...about(1),
      version: 1,
      stars: 1,
      body: "The singer is a fool, and so is everybody who paid for this.",
      name: "Farhan",
      reports: [
        { reason: "offensive", note: "", created_at: ago(2) },
        {
          reason: "other",
          note: "He writes this under every concert.",
          created_at: ago(1),
        },
      ],
    },
    {
      ...plain,
      ...about(2, 1),
      version: 3,
      stars: 1,
      body: "গান ভালো ছিল না।\nআয়োজকের ফোন নম্বর চাইলে আমাকে লিখুন।",
      name: "আরিফ হোসেন",
      updated_at: ago(1),
      reports: [{ reason: "private", note: "", created_at: ago(2) }],
      decisions: [
        {
          action: "keep",
          note: "",
          stars: 2,
          body: "গান ভালো ছিল না।",
          created_at: ago(5),
        },
      ],
    },
    {
      ...plain,
      ...about(3, 2),
      version: 2,
      stars: 2,
      body: "We waited an hour at the door.",
      name: null,
      updated_at: ago(1),
      hidden_reason: "Please say what went wrong without insulting anybody.",
      reports: [],
      decisions: [
        {
          action: "hide",
          note: "Please say what went wrong without insulting anybody.",
          stars: 1,
          body: "The man at the door is an idiot.",
          created_at: ago(3),
        },
      ],
    },
    {
      ...plain,
      ...about(4, 3),
      version: 1,
      stars: 5,
      body: "",
      name: "Mitu",
      reports: [{ reason: "spam", note: "", created_at: ago(1) }],
    },
    {
      ...plain,
      ...about(5, 4),
      version: 1,
      stars: 1,
      body: "Buy cheaper tickets from me instead!",
      name: "Best Deals",
      waiting: false,
      hidden_reason: "This is an advertisement.",
      reports: [],
      decisions: [
        {
          action: "hide",
          note: "This is an advertisement.",
          stars: 1,
          body: "Buy cheaper tickets from me instead!",
          created_at: ago(4),
        },
      ],
    },
  ];
}
/** What the author of the fourth writes while an administrator reads it. */
export const labChanged = {
  id: labId(21, 4),
  version: 2,
  body: "Come to my shop in Mirpur 10 for posters.",
};
/** Another administrator is faster with the first when `?late=1`. */
export const labFirstCase = labId(21, 1);
