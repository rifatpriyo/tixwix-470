import type { SmallTalk } from "@/lib/assistant";
import type { EventDetail } from "@/lib/events";

/** The words of a text. NFC writes the Bangla letters that have two spellings
    in one way. */
const wordsOf = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, "")
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Words that people use for the same thing. A host writes "car park", and
    somebody asks "গাড়ি রাখব কোথায়?". The first list is what the host's entries
    are searched for as well, the second what else means it. */
const topics = (
  [
    [
      "parking car park vehicle",
      "bike motorcycle cycle gari garage পার্কিং গাড়ি বাইক সাইকেল",
    ],
    [
      "food drink snack water",
      "eat eating meal lunch dinner restaurant canteen khabar khabo pani খাবার খাওয়া পানি নাস্তা",
    ],
    [
      "child children kid age",
      "baby babies infant toddler son daughter family baccha bachcha shishu বাচ্চা শিশু বয়স ছেলে মেয়ে",
    ],
    [
      "late latecomer door gate arrive",
      "entry enter early deri dhuk দেরি প্রবেশ ঢুক গেট দরজা",
    ],
    [
      "photo camera video record phone",
      "picture selfie filming mobile chobi ছবি ক্যামেরা ভিডিও মোবাইল ফোন",
    ],
    ["bag luggage", "backpack purse locker cloakroom ব্যাগ লাগেজ"],
    [
      "wheelchair disabled lift ramp",
      "disability accessible elevator stairs হুইলচেয়ার প্রতিবন্ধী লিফট",
    ],
    [
      "metro bus station address walk",
      "location direction directions route map reach jabo thikana ঠিকানা যাব যাওয়া মেট্রো বাস রাস্তা",
    ],
    ["dress clothes", "wear costume outfit attire পোশাক কাপড়"],
    ["language subtitle", "bangla bengali english hindi dubbed ভাষা সাবটাইটেল"],
    ["refund cancel money", "return cancellation ferot রিফান্ড ফেরত বাতিল"],
    ["smoking alcohol", "smoke cigarette vape beer ধূমপান সিগারেট"],
    ["toilet washroom prayer", "restroom bathroom namaz নামাজ টয়লেট বাথরুম"],
    [
      "duration interval break",
      "long length minutes hours finish কতক্ষণ বিরতি",
    ],
  ] as const
).map(([search, others]) => ({
  search,
  words: wordsOf(`${search} ${others}`),
}));

/** Bangla puts endings on a word, and English mostly an "s". */
const means = (said: string, word: string) =>
  /[\u0980-\u09ff]/.test(word)
    ? said.startsWith(word)
    : said === word || said === `${word}s`;
const otherWords = (text: string) => {
  const said = wordsOf(text);
  return topics
    .filter(({ words }) =>
      words.some((word) => said.some((one) => means(one, word))),
    )
    .map(({ search }) => search);
};

/** What the host's entries are searched for: the question, other words for it,
    and the question before, because "and for two?" goes on from there. */
export function searchText(question: string, before = "", most = 500) {
  const own = otherWords(question);
  // A question with a subject of its own does not need the one before.
  const rest = own.length ? own : [before, ...otherWords(before)];
  return [question, ...rest].join(" ").trim().slice(0, most).trim();
}

/** Words that say nothing about which event is meant. */
const common = new Set(
  "the and for with you your are is was what when where which who how can does did there this that these those from about tell show event events ticket tickets price cost much many time date day today tonight tomorrow week weekend month any some have has will want book buy seat seats live night of in on at to an me my it do be or if so we us not no yes please sir".split(
    " ",
  ),
);
const telling = (text: string) => [
  ...new Set(
    wordsOf(text).filter((word) => word.length > 1 && !common.has(word)),
  ),
];
/** Whether two words are one, with an ending on either: "concerts", "ঢাকায়". */
const alike = (a: string, b: string) =>
  a === b ||
  (Math.min(a.length, b.length) > 3 &&
    Math.abs(a.length - b.length) < 3 &&
    (a.startsWith(b) || b.startsWith(a)));
const shares = (asked: string[], text: string) => {
  const there = wordsOf(text);
  return asked.filter((word) => there.some((other) => alike(word, other)))
    .length;
};

type Listed = Pick<EventDetail, "title" | "description" | "category" | "venue">;
/** The events that best fit what was asked first, and otherwise in the order
    they came in. */
export function rankEvents<T extends Listed>(events: T[], question: string) {
  const asked = telling(question);
  const place = ({ title, description, category, venue }: T) =>
    8 * shares(asked, title) +
    3 * shares(asked, `${category} ${venue?.name ?? ""} ${venue?.city ?? ""}`) +
    shares(asked, description);
  return events
    .map((event) => ({ event, place: place(event) }))
    .toSorted((a, b) => b.place - a.place)
    .map(({ event }) => event);
}
/** The one event whose title the text names. Two that fit equally are none. */
export function namedEvent<T extends Listed>(
  events: T[],
  text: string,
): T | null {
  const asked = telling(text);
  const [first, second] = events
    .map((event) => {
      const said = shares(asked, event.title);
      return { event, said, part: said / (telling(event.title).length || 1) };
    })
    .filter(({ said, part }) => said > 1 || part >= 0.5)
    .toSorted((a, b) => b.said - a.said || b.part - a.part);
  // Only a whole title decides between two that share the words that were said.
  const sure =
    first?.said !== second?.said || (first?.part === 1 && second?.part !== 1);
  return first && sure ? first.event : null;
}

const plain: [SmallTalk, RegExp][] = [
  [
    "greeting",
    /^(hi+|hello+|hey+|salam|slm|ass?alamu? ?(alaikum|walaikum)|good (morning|afternoon|evening)|হ্যালো|হাই|সালাম|আসসালামু আলাইকুম|নমস্কার)( (there|sir|bhai|vai|ভাই|স্যার))?$/u,
  ],
  [
    "thanks",
    /^((ok|okay|great) )?(thanks?|thx|tnx|dhonnobad|ধন্যবাদ)( (you|u|sir|bhai|vai|so|very|much|a|lot|ভাই|স্যার))*$/u,
  ],
  [
    "goodbye",
    /^(bye+|bye bye|goodbye|good night|allah hafez|khoda hafez|আল্লাহ হাফেজ|খোদা হাফেজ)$/u,
  ],
];
/** A message that is only a greeting, thanks or a goodbye needs no model. */
export function onlySmallTalk(text: string): SmallTalk | null {
  const said = wordsOf(text).join(" ");
  return plain.find(([, words]) => words.test(said))?.[0] ?? null;
}
