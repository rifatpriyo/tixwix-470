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
  it("promises no refunds when nobody has a ticket", () => {
    expect(scheduleEffects("cancel", [session("a", 60)]).join(" ")).not.toMatch(
      /money back/,
    );
  });
});
