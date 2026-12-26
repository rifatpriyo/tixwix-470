import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/domain";
import { accountGroups, currentHref, workspaceGroups } from "@/lib/navigation";

const hrefsOf = (roles: Role[], payouts: boolean, aftercare = false) =>
  accountGroups(roles, payouts, aftercare).flatMap((group) =>
    group.links.map((link) => link.href),
  );
const hrefs = (...roles: Role[]) => hrefsOf(roles, false);

describe("account menu", () => {
  it("shows only the groups a role can use", () => {
    expect(accountGroups(["customer"]).map((g) => g.title)).toEqual([
      "Your account",
    ]);
    expect(
      hrefs("customer").filter((href) => /^\/(host|admin|check-in)/.test(href)),
    ).toEqual([]);
    expect(hrefs("customer", "host")).toContain("/host/events/new");
    // An administrator who hosts nothing has no report to read.
    for (const roles of [["customer"], ["admin"], ["customer", "admin"]])
      expect(hrefs(...(roles as Role[]))).not.toContain("/host/reports");
    expect(hrefs("customer", "admin")).toContain("/admin/payments");
    expect(hrefs("admin")).not.toContain("/dashboard/tickets");
  });
  it("shows payouts only when the database has them, and to whom they belong", () => {
    const [host, admin] = ["/host/earnings", "/admin/settlements"];
    const everybody: Role[] = ["customer", "host", "admin"];
    for (const href of [host, admin]) {
      expect(hrefsOf(everybody, false)).not.toContain(href);
      expect(hrefsOf(["customer"], true)).not.toContain(href);
      expect(hrefsOf(everybody, true)).toContain(href);
    }
    expect(hrefsOf(["customer", "host"], true)).not.toContain(admin);
    expect(hrefsOf(["customer", "admin"], true)).not.toContain(host);
  });
  it("shows complaints and points only when the database has them", () => {
    const own: [Role, string][] = [
      ["customer", "/dashboard/points"],
      ["host", "/host/complaints"],
      ["admin", "/admin/complaints"],
    ];
    for (const [role, href] of own) {
      expect(hrefsOf([role], true)).not.toContain(href);
      for (const [other] of own)
        expect(hrefsOf([other], true, true).includes(href)).toBe(
          other === role,
        );
    }
  });
  it("lists every destination once, and each one is a page", () => {
    const all = hrefsOf(["customer", "host", "admin"], true, true);
    expect(new Set(all).size).toBe(all.length);
    for (const href of new Set([
      ...all,
      ...hrefs("customer"),
      ...hrefs("admin"),
    ]))
      expect(
        // The host dashboard has a folder of its own, so that its placeholder
        // does not stand above the reports.
        ["", "/(home)"].some((folder) =>
          existsSync(`src/app${href}${folder}/page.tsx`),
        ),
        href,
      ).toBe(true);
  });
});

describe("workspace menu", () => {
  it("has the reports right after the host dashboard", () => {
    const [, hosting] = workspaceGroups(["customer", "host"]);
    expect(hosting.links.map(({ label }) => label)).toEqual([
      "Host dashboard",
      "Reports",
      "Ticket check-in",
    ]);
    const [, earning] = workspaceGroups(["customer", "host"], true);
    expect(earning.links.map(({ label }) => label)).toEqual([
      "Host dashboard",
      "Reports",
      "Earnings",
      "Ticket check-in",
    ]);
  });
  it("has the same places as the account menu, without the action", () => {
    const places = workspaceGroups(["customer", "host", "admin"]).flatMap(
      ({ links }) => links.map(({ href }) => href),
    );
    expect(places).toEqual(
      hrefs("customer", "host", "admin").filter(
        (href) => href !== "/host/events/new",
      ),
    );
  });
  it("marks the place a page belongs to", () => {
    const host = workspaceGroups(["customer", "host"]);
    const admin = workspaceGroups(["customer", "admin"]);
    const marked: [string, typeof host, string | null][] = [
      ["/dashboard", host, "/dashboard"],
      ["/dashboard/tickets", host, "/dashboard/tickets"],
      ["/dashboard/unknown", host, "/dashboard"],
      ["/host/events/new", host, "/host"],
      ["/host/reports", host, "/host/reports"],
      ["/host/events/1/operations", host, "/host"],
      ["/manage/events/1/promos", host, "/host"],
      ["/manage/events/1/promos", admin, "/admin/events"],
      ["/admin/events/1", admin, "/admin/events"],
      ["/admin", admin, null],
      ["/check-in", admin, "/check-in"],
      ["/hosting", host, null],
    ];
    for (const [path, groups, href] of marked)
      expect(currentHref(path, groups), path).toBe(href);
  });
});
