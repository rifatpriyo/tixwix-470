import { describe, expect, it } from "vitest";
import { afterPromo, promoState } from "@/lib/checkout";
import { reviewNotes } from "@/lib/event-review";

const now = Date.parse("2026-12-01T12:00:00Z");
const session = (hours: number, length = 2) => ({
  id: String(hours),
  starts_at: new Date(now + hours * 3_600_000).toISOString(),
  ends_at: new Date(now + (hours + length) * 3_600_000).toISOString(),
});
const event = {
  sessions: [session(200)],
  poster: "poster.png",
  description: "An evening of acoustic music with local artists in Dhaka.",
};

describe("notes for a reviewer", () => {
  it("says nothing about an ordinary event", () => {
    expect(reviewNotes(event, now)).toEqual([]);
  });
  it("points at times, a missing poster and a short text", () => {
    expect(
      reviewNotes(
        { sessions: [session(20, 13)], poster: null, description: "Soon." },
        now,
      ),
    ).toEqual([
      "The first session starts within two days.",
      "A session lasts longer than twelve hours.",
      "There is no poster.",
      "The description is very short.",
    ]);
    expect(reviewNotes({ ...event, sessions: [session(-5)] }, now)).toEqual([
      "A session has started already.",
    ]);
  });
  it("leaves canceled sessions out", () => {
    const canceled = { ...session(-5), canceled_at: "2026-11-01T00:00:00Z" };
    expect(
      reviewNotes({ ...event, sessions: [canceled, session(200)] }, now),
    ).toEqual([]);
  });
});

describe("promo campaigns", () => {
  const campaign = {
    enabled: true,
    starts_at: "2026-12-01T00:00:00Z",
    ends_at: "2026-12-02T00:00:00Z",
  };
  it("knows what a campaign is doing", () => {
    expect(promoState(campaign, now)).toBe("running");
    expect(promoState({ ...campaign, enabled: false }, now)).toBe("off");
    expect(promoState(campaign, Date.parse("2026-11-30T00:00:00Z"))).toBe(
      "scheduled",
    );
    expect(promoState(campaign, Date.parse(campaign.ends_at))).toBe("ended");
  });
  it("counts the example like the database", () => {
    expect(afterPromo({ kind: "fixed", value: 5_000 }, 80_000)).toBe(75_000);
    expect(afterPromo({ kind: "fixed", value: 90_000 }, 80_000)).toBe(0);
    // 33% of 999 is 329.67, and the discount is rounded down.
    expect(afterPromo({ kind: "percent", value: 33 }, 999)).toBe(670);
  });
});
