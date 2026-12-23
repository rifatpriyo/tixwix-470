import { describe, expect, it } from "vitest";
import {
  eventGroups,
  eventNow,
  letIn,
  outcomeOf,
  outcomes,
  refusedDetail,
  sessionNow,
} from "@/lib/check-in";

// 18:20 in Dhaka on Friday 25 December.
const now = Date.parse("2026-12-25T12:20:00Z");
const at = (starts_at: string) => ({ id: starts_at, starts_at });
const event = (id: string, ...sessions: string[]) => ({
  id,
  title: id,
  sessions: sessions.map(at),
});

describe("which session the door opens with", () => {
  it("takes the nearest start", () => {
    expect(
      sessionNow(
        [
          "2026-12-25T08:00:00Z",
          "2026-12-25T13:00:00Z",
          "2026-12-26T13:00:00Z",
        ].map(at),
        now,
      )?.id,
    ).toBe("2026-12-25T13:00:00Z");
  });
  it("keeps a session that has only just begun", () => {
    expect(
      sessionNow(["2026-12-25T12:00:00Z", "2026-12-25T14:00:00Z"].map(at), now)
        ?.id,
    ).toBe("2026-12-25T12:00:00Z");
  });
  it("moves on from one that began over two hours ago", () => {
    expect(
      sessionNow(["2026-12-25T10:00:00Z", "2026-12-25T15:00:00Z"].map(at), now)
        ?.id,
    ).toBe("2026-12-25T15:00:00Z");
  });
  it("falls back to the last one when everything is over", () => {
    expect(
      sessionNow(["2026-11-01T10:00:00Z", "2026-11-02T10:00:00Z"].map(at), now)
        ?.id,
    ).toBe("2026-11-02T10:00:00Z");
    expect(sessionNow([], now)).toBeUndefined();
  });
});

describe("which event the door opens with", () => {
  const events = [
    event("A", "2027-01-05T12:00:00Z"),
    event("B", "2026-12-25T13:00:00Z"),
    event("C"),
  ];
  it("prefers the one that was asked for, even without a session", () => {
    expect(eventNow(events, now, "C")?.id).toBe("C");
  });
  it("otherwise takes the one nearest to now", () => {
    expect(eventNow(events, now)?.id).toBe("B");
    expect(eventNow(events, now, "somebody else's")?.id).toBe("B");
  });
  it("copes with events that have no session, and with none at all", () => {
    expect(eventNow([event("C")], now)?.id).toBe("C");
    expect(eventNow([], now)).toBeUndefined();
  });
  it("lists today first and leaves out empty groups", () => {
    expect(
      eventGroups(events, now).map(({ label, events }) => [
        label,
        events.map(({ id }) => id),
      ]),
    ).toEqual([
      ["Today", ["B"]],
      ["Other days", ["A"]],
      ["No session yet", ["C"]],
    ]);
    expect(eventGroups([events[0]], now)).toHaveLength(1);
  });
  it("counts days in Dhaka, not in UTC", () => {
    // 00:30 on the 26th in Dhaka is still the 25th in UTC.
    expect(eventGroups([event("late", "2026-12-25T18:30:00Z")], now)).toEqual([
      expect.objectContaining({ label: "Other days" }),
    ]);
  });
});

it("says when a ticket was used", () => {
  expect(letIn("2026-12-25T12:19:40Z", now)).toBe("18:19, just now");
  expect(letIn("2026-12-25T12:19:00Z", now)).toBe("18:19, 1 minute ago");
  expect(letIn("2026-12-25T11:50:00Z", now)).toBe("17:50, 30 minutes ago");
  expect(letIn("2026-12-25T10:10:00Z", now)).toBe("16:10, 2 hours ago");
  // Another day is named, with its year once that is not this one.
  expect(letIn("2026-12-24T12:20:00Z", now)).toMatch(
    /^Thu 24 Dec( 2026)?, 18:20$/,
  );
  // A phone whose clock runs behind the server's.
  expect(letIn("2026-12-25T12:20:30Z", now)).toBe("18:20, just now");
});

it("tells a code that was passed on from one that is not valid", () => {
  const passed = outcomeOf({ status: "invalid", reason: "transferred" });
  expect(outcomes[passed]).toMatchObject({
    tone: "stop",
    title: "This ticket was passed on.",
    short: "Passed on",
  });
  expect(refusedDetail.passed_on).toBe(
    "Its new holder has a new code. This one stopped working.",
  );
  // An older database gives no reason. Then the words are those from before.
  expect(outcomes[outcomeOf({ status: "invalid" })].title).toBe(
    "This ticket is invalid or canceled.",
  );
  expect(outcomeOf({ status: "wrong_session" })).toBe("wrong_session");
});

it("waits for a person only when nobody knows about the ticket", () => {
  for (const [outcome, { stay }] of Object.entries(outcomes))
    if (outcome === "unchecked") expect(stay).toBeUndefined();
    else expect(stay).toBeLessThanOrEqual(5000);
});
