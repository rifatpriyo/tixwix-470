import { describe, expect, it } from "vitest";
import {
  eligibleSessions,
  scheduleEffects,
  shiftText,
} from "@/lib/schedule-effects";

const minute = 60_000;
const now = Date.parse("2026-12-01T12:00:00Z");
const session = (id: string, start: number, unused = 0, canceled = false) => ({
  id,
  starts_at: new Date(now + start * minute).toISOString(),
  ends_at: new Date(now + (start + 120) * minute).toISOString(),
  revision: 0,
  canceled_at: canceled ? new Date(now).toISOString() : null,
  unused,
});

describe("schedule change", () => {
  it("says how far sessions move", () => {
    expect(shiftText(1440 * minute)).toBe("1 day later");
    expect(shiftText(-(2 * 1440 + 90) * minute)).toBe(
      "2 days, 1 hour and 30 minutes earlier",
    );
    expect(shiftText(0)).toBe("at the same time");
  });
  it("offers the sessions that the database would change", () => {
    const all = [
      session("over", -300),
      session("running", -60),
      session("next", 60),
      session("off", 60, 0, true),
    ];
    const ids = (action: "cancel" | "reschedule") =>
      eligibleSessions(all, action, now).map(({ id }) => id);
    expect(ids("cancel")).toEqual(["running", "next"]);
    expect(ids("reschedule")).toEqual(["next"]);
  });
  it("counts the tickets that are affected", () => {
    const cancel = scheduleEffects("cancel", [
      session("a", 60, 3),
      session("b", 90, 4),
    ]).join(" ");
    expect(cancel).toContain("7 unused tickets stop working");
    expect(cancel).toContain("these sessions closes");
    expect(cancel).toContain("cannot be opened again");
    const move = scheduleEffects("reschedule", [session("a", 60, 1)]).join(" ");
    expect(move).toContain("1 unused ticket is put on hold");
    expect(move).toContain("new code");
    expect(move).not.toContain("cannot be opened again");
  });
  it("says how many tickets go along without a question", () => {
    const passed = (unused: number, passed_on: number) => ({
      ...session("a", 60, unused),
      passed_on,
    });
    const move = (...sessions: ReturnType<typeof passed>[]) =>
      scheduleEffects("reschedule", sessions).join(" ");
    const some = move(passed(5, 1), passed(4, 2));
    expect(some).toContain("6 unused tickets are put on hold");
    expect(some).toContain(
      "3 unused tickets that the buyer passed on go along to the new time without a question",
    );
    // Nobody is left who has to answer.
    const all = move(passed(1, 1));
    expect(all).toContain(
      "1 unused ticket that the buyer passed on goes along",
    );
    expect(all).not.toMatch(/on hold|accepts|Nobody/);
    // None were passed on, or the database does not know: the words of before.
    const before = scheduleEffects("reschedule", [session("a", 60, 5)]);
    expect(scheduleEffects("reschedule", [passed(5, 0)])).toEqual(before);
    expect(before.join(" ")).not.toContain("passed on");
    expect(before.slice(0, 2)).toEqual([
      "5 unused tickets are put on hold until the owner accepts the new time or asks for all their money back.",
      "Everyone who accepts gets a new code. Tickets they downloaded before stop working.",
    ]);
    // Only the buyer is paid back.
    expect(scheduleEffects("cancel", [passed(5, 1)]).join(" ")).toContain(
      "The people who bought them can ask for all their money back.",
    );
  });
  it("promises no refunds when nobody has a ticket", () => {
    expect(scheduleEffects("cancel", [session("a", 60)]).join(" ")).not.toMatch(
      /money back/,
    );
  });
});
