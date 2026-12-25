import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  rpc: vi.fn(),
  publicRpc: vi.fn(),
  find: vi.fn(),
  ownFind: vi.fn(),
}));
vi.mock("@/services/context", () => ({ requestContext: mocks.context }));
vi.mock("@/services/events", () => ({
  publicEvents: () => ({ find: mocks.find, db: { rpc: mocks.publicRpc } }),
}));
// As somebody who is signed in. Only asked when everybody else gets nothing.
vi.mock("@/repositories/events", () => ({
  EventRepository: class {
    find = mocks.ownFind;
    constructor(readonly db: unknown) {}
  },
}));

import {
  decideReview,
  eventReviews,
  myVisits,
  reportedReviews,
  reportReview,
  saveReview,
} from "@/controllers/ratings";
import {
  averageText,
  authorName,
  changedSinceDecision,
  characters,
  cleanText,
  oneDecimal,
  reasons,
  reviewMonth,
  sortVisits,
  starCount,
  type EventRatings,
  type OwnRating,
  type RatingCase,
  type Visit,
} from "@/lib/ratings";

const origin = "https://tixwix.example";
const id = (n: number) =>
  `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const own: OwnRating = {
  id: id(1),
  stars: 4,
  body: "Loud.",
  created_at: "2026-12-20T18:00:00Z",
  updated_at: "2026-12-20T18:00:00Z",
  hidden_reason: null,
};
const visit: Visit = {
  event_id: id(2),
  event_title: "Two Storeys High",
  venue_name: "Meghna Hall",
  starts_at: "2026-12-20T13:00:00Z",
  slug: "two-storeys-high",
  review: null,
};
const ratings: EventRatings = {
  count: 2,
  average: 4.5,
  spread: [0, 0, 0, 1, 1],
  organizer: { count: 2, average: 4.5 },
  reviews: [],
};
const review = {
  id: id(1),
  stars: 5,
  body: "",
  name: null,
  created_at: "2026-11-30T18:00:00Z",
  edited: false,
};
const one: RatingCase = {
  id: id(1),
  version: 2,
  stars: 1,
  body: "Bad.",
  name: "Nusrat Jahan",
  event_id: id(2),
  event_title: "Two Storeys High",
  created_at: "2026-12-20T18:00:00Z",
  updated_at: "2026-12-21T18:00:00Z",
  hidden_reason: null,
  waiting: true,
  reports: [],
  decisions: [],
};

const post = (data: unknown, from = origin) =>
  new Request(`${origin}/api/reviews`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: from },
    body: JSON.stringify(data),
  });
const get = (query = "") => new Request(`${origin}/api/reviews${query}`);
const written = { event_id: id(2), stars: 4, body: "Loud." };
const told = { reason: "spam", note: "" };
const kept = { version: 2, action: "keep" };
/** The requests that need somebody, each as it should be. */
const requests = {
  visits: () => myVisits(get()),
  save: (data: unknown = written) => saveReview(post(data)),
  report: (data: unknown = told) => reportReview(post(data), id(1)),
  queue: () => reportedReviews(get()),
  decide: (data: unknown = kept) => decideReview(post(data), id(1)),
};
const answers = (data: unknown) =>
  mocks.rpc.mockResolvedValue({ data, error: null });
const refuse = (code: string, message = "") =>
  mocks.rpc.mockResolvedValue({ data: null, error: { code, message } });
const as = (...roles: string[]) =>
  mocks.context.mockResolvedValue({
    viewer: { id: "somebody", roles },
    db: { rpc: mocks.rpc },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_URL", origin);
  as("customer", "admin");
  answers([]);
  mocks.find.mockResolvedValue({ id: id(2) });
  mocks.publicRpc.mockResolvedValue({ data: ratings, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("the words about reviews", () => {
  it("says an average in one way everywhere", () => {
    expect(averageText({ count: 12, average: 4.5 })).toBe(
      "4.5 out of 5 from 12 people",
    );
    expect(averageText({ count: 1, average: 4 })).toBe(
      "4.0 out of 5 from 1 person",
    );
    expect(averageText({ count: 1234, average: 5 })).toBe(
      "5.0 out of 5 from 1,234 people",
    );
    expect(averageText({ count: 0, average: null })).toBeNull();
    expect(oneDecimal(3)).toBe("3.0");
    expect([1, 2].map(starCount)).toEqual(["1 star", "2 stars"]);
  });
  it("names the month in Dhaka", () => {
    // The first moment of December there.
    expect(reviewMonth("2026-11-30T18:00:00Z")).toBe("December 2026");
    expect(reviewMonth("2026-11-30T17:59:59Z")).toBe("November 2026");
  });
  it("has a name for somebody without one, and words for every reason", () => {
    expect(authorName(null)).toBe("A TixWix customer");
    expect(authorName("Nusrat")).toBe("Nusrat");
    expect(Object.keys(reasons)).toEqual([
      "offensive",
      "private",
      "spam",
      "other",
    ]);
  });
  it("counts characters as the database does", () => {
    expect(characters("🎉🎉")).toBe(2);
    expect(characters("  খুব ভালো \n")).toBe([..."খুব ভালো"].length);
    expect(cleanText("One\r\nTwo\rThree\u0000\u0007\n\n\tFour\ud800 ")).toBe(
      "One\nTwo\nThree\n\n\tFour",
    );
  });
  it("sorts what waits from what is written", () => {
    const done = { ...visit, event_id: id(3), review: own };
    expect(sortVisits([visit, done])).toEqual({
      waiting: [visit],
      written: [done],
    });
  });
  it("knows whether the words changed after the last decision", () => {
    const decided = {
      action: "keep" as const,
      note: "",
      stars: 1,
      body: "Bad.",
      created_at: one.created_at,
    };
    expect(changedSinceDecision(one)).toBe(false);
    expect(changedSinceDecision({ ...one, decisions: [decided] })).toBe(false);
    expect(
      changedSinceDecision({ ...one, stars: 2, decisions: [decided] }),
    ).toBe(true);
    expect(
      changedSinceDecision({ ...one, body: "Worse.", decisions: [decided] }),
    ).toBe(true);
  });
});

describe("reviews over the API (mocked Supabase RPCs)", () => {
  it("reads an event's reviews with the visitor's key", async () => {
    mocks.publicRpc.mockResolvedValue({
      data: { ...ratings, reviews: Array(11).fill(review) },
      error: null,
    });
    const response = await eventReviews(get("?page=2"), "two-storeys-high");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      ratings: { ...ratings, reviews: Array(10).fill(review) },
      page: 2,
      has_more: true,
    });
    expect(mocks.find).toHaveBeenCalledWith("two-storeys-high", true);
    expect(mocks.publicRpc.mock.calls).toEqual([
      ["event_ratings", { p_event: id(2), p_page: 2 }],
    ]);
    // Who asks makes no difference.
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("answers 404 for no such event, one that just closed, and no reviews at all", async () => {
    const status = async () =>
      (await eventReviews(get(), "two-storeys-high")).status;
    expect(await status()).toBe(200);
    for (const code of ["P0002", "PGRST202"]) {
      mocks.publicRpc.mockResolvedValue({ data: null, error: { code } });
      expect(await status()).toBe(404);
    }
    mocks.publicRpc.mockResolvedValue({ data: null, error: { code: "X" } });
    expect(await status()).toBe(503);
    // Then only a guest of a private event may know more.
    mocks.find.mockResolvedValue(null);
    mocks.context.mockResolvedValue(null);
    expect(await status()).toBe(404);
    as("customer");
    mocks.ownFind.mockResolvedValue(null);
    expect(await status()).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect((await eventReviews(get("?page=0"), "x")).status).toBe(422);
  });
  it("reads a private event's reviews as the guest who asks", async () => {
    mocks.find.mockResolvedValue(null);
    mocks.ownFind.mockResolvedValue({ id: id(3) });
    answers(ratings);
    const response = await eventReviews(get(), "for-guests");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.ownFind).toHaveBeenCalledWith("for-guests", true);
    expect(mocks.rpc.mock.calls).toEqual([
      ["event_ratings", { p_event: id(3), p_page: 1 }],
    ]);
    expect(mocks.publicRpc).not.toHaveBeenCalled();
  });

  it("lists visits, 25 on a page", async () => {
    answers(Array(26).fill(visit));
    const response = await myVisits(get("?page=3"));
    expect(await response.json()).toEqual({
      visits: Array(25).fill(visit),
      page: 3,
      has_more: true,
    });
    expect(mocks.rpc.mock.calls).toEqual([["my_visits", { p_page: 3 }]]);
  });

  it("saves a review without anything that nobody can see", async () => {
    answers(own);
    const response = await requests.save({
      ...written,
      body: " Loud.\r\nVery.\u0000 ",
      author_id: id(9),
      hidden_reason: null,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ review: own });
    expect(mocks.rpc.mock.calls).toEqual([
      ["save_rating", { p_event: id(2), p_stars: 4, p_body: "Loud.\nVery." }],
    ]);
    await requests.save({ event_id: id(2), stars: 5 });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "save_rating",
      expect.objectContaining({ p_body: "" }),
    );
  });
  it("counts 1000 characters and not 1000 halves of an emoji", async () => {
    answers(own);
    expect(
      (await requests.save({ ...written, body: "🎉".repeat(1000) })).status,
    ).toBe(200);
    const response = await requests.save({
      ...written,
      body: "🎉".repeat(1001),
    });
    expect(response.status).toBe(422);
    expect((await response.json()).fields).toEqual({
      body: ["Write at most 1000 characters."],
    });
  });
  it("refuses values that are not right, before the database", async () => {
    for (const [response, field] of [
      [await requests.save({ ...written, stars: 0 }), "stars"],
      [await requests.save({ ...written, stars: 6 }), "stars"],
      [await requests.save({ ...written, stars: 2.5 }), "stars"],
      [await requests.save({ ...written, stars: "5" }), "stars"],
      [await requests.save({ ...written, stars: undefined }), "stars"],
      [await requests.save({ ...written, event_id: "x" }), "event_id"],
      [await requests.save({ ...written, body: 5 }), "body"],
      [await requests.report({ reason: "boring" }), "reason"],
      [await requests.report({ ...told, note: "x".repeat(501) }), "note"],
      [await requests.decide({ ...kept, action: "delete" }), "action"],
      [await requests.decide({ ...kept, version: 0 }), "version"],
      [await requests.decide({ ...kept, action: "hide" }), "note"],
      [await requests.decide({ ...kept, action: "hide", note: " " }), "note"],
    ] as const) {
      expect(response.status).toBe(422);
      expect((await response.json()).fields[field]).toHaveLength(1);
    }
    for (const response of [
      await reportReview(post(told), "x"),
      await decideReview(post(kept), "x"),
      await reportedReviews(get("?list=all")),
      await myVisits(get("?page=1001")),
    ])
      expect(response.status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reports a review, and says nothing else", async () => {
    answers({ reported: true });
    const response = await requests.report({
      reason: "other",
      note: " Look. ",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reported: true });
    expect(mocks.rpc.mock.calls).toEqual([
      ["report_rating", { p_id: id(1), p_reason: "other", p_note: "Look." }],
    ]);
  });

  it("gives an administrator two lists", async () => {
    answers([one]);
    expect(await (await requests.queue()).json()).toEqual({
      cases: [one],
      page: 1,
      has_more: false,
    });
    await reportedReviews(get("?list=hidden&page=2"));
    expect(mocks.rpc.mock.calls).toEqual([
      ["rating_queue", { p_list: "waiting", p_page: 1 }],
      ["rating_queue", { p_list: "hidden", p_page: 2 }],
    ]);
  });
  it("decides about one version", async () => {
    answers(one);
    const response = await requests.decide({
      version: 2,
      action: "hide",
      note: " Rude. ",
    });
    expect(await response.json()).toEqual({ case: one });
    expect(mocks.rpc.mock.calls).toEqual([
      [
        "decide_rating",
        { p_id: id(1), p_version: 2, p_action: "hide", p_note: "Rude." },
      ],
    ]);
  });

  it("asks everybody else to sign in, and refuses the wrong role", async () => {
    mocks.context.mockResolvedValue(null);
    for (const send of Object.values(requests))
      expect((await send()).status).toBe(401);
    as("host");
    for (const send of [
      requests.visits,
      requests.save,
      requests.queue,
      requests.decide,
    ])
      expect((await send()).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
    as("customer", "host");
    for (const send of [requests.queue, requests.decide])
      expect((await send()).status).toBe(403);
    // A host can report a review like everybody else.
    answers({ reported: true });
    as("host");
    expect((await requests.report()).status).toBe(200);
  });
  it("only takes a change that comes from the site", async () => {
    for (const response of [
      await saveReview(post(written, "https://elsewhere.example")),
      await reportReview(post(told, "https://elsewhere.example"), id(1)),
      await decideReview(post(kept, "https://elsewhere.example"), id(1)),
    ])
      expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("passes on what the database refuses", async () => {
    const words = "You can review this event when it is over.";
    for (const send of [requests.save, requests.report, requests.decide]) {
      for (const [code, status] of [
        ["42501", 403],
        ["22023", 422],
        ["P0002", 404],
      ] as const) {
        refuse(code);
        expect((await send()).status).toBe(status);
      }
      refuse("PT409", words);
      const late = await send();
      expect(late.status).toBe(409);
      expect((await late.json()).error).toBe(words);
      refuse("08006", "connection to 10.0.0.1 failed");
      const down = await send();
      expect(down.status).toBe(503);
      expect((await down.json()).error).toBe(
        "Reviews are temporarily unavailable. Try again.",
      );
    }
  });
  it("works on a database that knows no reviews", async () => {
    refuse("PGRST202");
    expect(await (await requests.visits()).json()).toEqual({
      visits: [],
      page: 1,
      has_more: false,
    });
    expect(await (await requests.queue()).json()).toEqual({
      cases: [],
      page: 1,
      has_more: false,
    });
    for (const send of [requests.save, requests.report, requests.decide]) {
      const response = await send();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "Reviews are not ready on this site yet.",
        code: "REVIEWS_UNAVAILABLE",
      });
    }
  });
});
