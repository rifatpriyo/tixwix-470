import { describe, expect, it, vi } from "vitest";
import { smallCache } from "@/lib/small-cache";

const word = (text: string) => vi.fn(async () => text);

describe("small cache", () => {
  it("does the work once, also for people who ask at the same moment", async () => {
    const cached = smallCache<string>(100, (text) => text.length);
    const work = word("poster");
    expect(await Promise.all([cached("a", work), cached("a", work)])).toEqual([
      "poster",
      "poster",
    ]);
    expect(await cached("a", work)).toBe("poster");
    expect(work).toHaveBeenCalledOnce();
  });
  it("lets go of what was asked for longest ago", async () => {
    const cached = smallCache<string>(10, (text) => text.length);
    const [a, b, c] = [word("aaaa"), word("bbbb"), word("cccc")];
    await cached("a", a);
    await cached("b", b);
    await cached("a", a); // now "b" is the oldest
    await cached("c", c);
    await cached("a", a);
    await cached("b", b);
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledTimes(2);
  });
  it("does not keep what is heavier than all it may hold", async () => {
    const cached = smallCache<string>(3, (text) => text.length);
    const [small, large] = [word("ab"), word("large")];
    await cached("small", small);
    await cached("large", large);
    await cached("large", large);
    await cached("small", small);
    expect(large).toHaveBeenCalledTimes(2);
    expect(small).toHaveBeenCalledOnce();
  });
  it("tries again after a failure", async () => {
    const cached = smallCache<string>(100, (text) => text.length);
    await expect(
      cached("a", () => Promise.reject(new Error("offline"))),
    ).rejects.toThrow("offline");
    expect(await cached("a", word("poster"))).toBe("poster");
  });
});
