import { describe, expect, it } from "vitest";
import { nearestTurn, placement } from "@/lib/stage";

describe("home page stage", () => {
  it("puts one poster in the light, facing forward", () => {
    for (const count of [1, 3, 4, 9])
      expect(placement(0, 0, count)).toMatchObject({
        x: 0,
        z: 0,
        turn: 0,
        opacity: 1,
        shade: 0,
      });
  });
  it("closes the row into a ring and hides posters where it joins", () => {
    // The last of nine stands just left of the first.
    expect(placement(8, 0, 9).x).toBeCloseTo(-placement(1, 0, 9).x);
    // Many turns either way land on the same picture.
    expect(placement(2, 11, 9).x).toBeCloseTo(placement(2, 2, 9).x);
    for (const count of [3, 4, 9])
      expect(placement(1, 1 - count / 2, count).opacity).toBe(0);
  });
  it("turns the short way round", () => {
    expect(nearestTurn(8, 0, 9)).toBe(-1);
    expect(nearestTurn(0, 8, 9)).toBe(9);
    expect(nearestTurn(2, 0, 9)).toBe(2);
  });
});
