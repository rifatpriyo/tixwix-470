import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/domain";
import { accountGroups } from "@/lib/navigation";

const hrefs = (...roles: Role[]) =>
  accountGroups(roles).flatMap((group) => group.links.map((link) => link.href));

describe("account menu", () => {
  it("shows only the groups a role can use", () => {
    expect(accountGroups(["customer"]).map((g) => g.title)).toEqual([
      "Your account",
    ]);
    expect(
      hrefs("customer").filter((href) => /^\/(host|admin|check-in)/.test(href)),
    ).toEqual([]);
    expect(hrefs("customer", "host")).toContain("/host/events/new");
    expect(hrefs("customer", "admin")).toContain("/admin/payments");
    expect(hrefs("admin")).not.toContain("/dashboard/tickets");
  });
  it("lists every destination once, and each one is a page", () => {
    const all = hrefs("customer", "host", "admin");
    expect(new Set(all).size).toBe(all.length);
    for (const href of new Set([
      ...all,
      ...hrefs("customer"),
      ...hrefs("admin"),
    ]))
      expect(existsSync(`src/app${href}/page.tsx`), href).toBe(true);
  });
});
