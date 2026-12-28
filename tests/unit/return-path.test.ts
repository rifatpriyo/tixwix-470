import { describe, expect, it } from "vitest";
import { returnPath, withReturn } from "@/lib/return-path";

describe("the way back after signing in", () => {
  it.each([
    "/events/monsoon-static?session=11111111-1111-4111-8111-111111111111#tickets",
    "/dashboard/tickets?page=2",
    "/",
  ])("keeps %s", (path) => {
    expect(returnPath(path)).toBe(path);
  });
  it.each([
    "https://evil.example/",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/..//evil.example",
    "/.//evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "javascript:alert(1)",
    "evil.example",
    " /events",
    "",
    null,
    undefined,
    ["/events", "//evil.example"],
    { toString: () => "/events" },
    `/events?q=${"a".repeat(600)}`,
    "/api/tickets",
    "/auth/callback?code=1",
    "/login?next=/login",
    "/Register",
    "/forgot-password",
  ])("refuses %j", (path) => {
    expect(returnPath(path)).toBeNull();
  });
  it("tidies a path but stays on this site", () => {
    expect(returnPath("/events/../dashboard")).toBe("/dashboard");
    expect(returnPath("/@evil.example")).toBe("/@evil.example");
  });
  it("travels inside a link", () => {
    expect(withReturn("/login", "/events/a?session=1#tickets")).toBe(
      "/login?next=%2Fevents%2Fa%3Fsession%3D1%23tickets",
    );
    expect(withReturn("/login", null)).toBe("/login");
  });
});
