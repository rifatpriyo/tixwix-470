import type { Role } from "@/lib/domain";

export type NavViewer = {
  email: string;
  roles: Role[];
  /** Whether the database knows payouts. */
  payouts: boolean;
  /** Whether it knows complaints and points. */
  aftercare: boolean;
};
export type NavGroup = {
  title: string;
  links: { href: string; label: string }[];
};
/** Links for the account menu, grouped by what the person can do. This only
    decides what to show. Every page checks access again on the server. */
export function accountGroups(
  roles: Role[],
  payouts = false,
  aftercare = false,
): NavGroup[] {
  const customer = roles.includes("customer");
  const host = roles.includes("host");
  const checkIn = { href: "/check-in", label: "Ticket check-in" };
  const groups: NavGroup[] = [
    {
      title: "Your account",
      links: [
        { href: "/dashboard", label: "My account" },
        ...(customer
          ? [
              { href: "/dashboard/tickets", label: "My tickets" },
              { href: "/dashboard/reviews", label: "My reviews" },
              { href: "/dashboard/waitlist", label: "My waitlist" },
              ...(aftercare
                ? [{ href: "/dashboard/points", label: "My points" }]
                : []),
            ]
          : []),
        { href: "/dashboard/notifications", label: "Notifications" },
        ...(host
          ? []
          : [
              {
                href: "/dashboard/host-application",
                label: "Host application",
              },
            ]),
      ],
    },
  ];
  if (host)
    groups.push({
      title: "Hosting",
      links: [
        { href: "/host", label: "Host dashboard" },
        { href: "/host/reports", label: "Reports" },
        ...(payouts ? [{ href: "/host/earnings", label: "Earnings" }] : []),
        ...(aftercare
          ? [{ href: "/host/complaints", label: "Complaints" }]
          : []),
        { href: "/host/events/new", label: "Create event" },
        checkIn,
      ],
    });
  if (roles.includes("admin"))
    groups.push({
      title: "Administration",
      links: [
        { href: "/admin/events", label: "Review events" },
        { href: "/admin/host-applications", label: "Review applications" },
        { href: "/admin/reviews", label: "Reported reviews" },
        ...(aftercare
          ? [{ href: "/admin/complaints", label: "Complaint cases" }]
          : []),
        { href: "/admin/payments", label: "Payment reconciliation" },
        ...(payouts
          ? [{ href: "/admin/settlements", label: "Settlements" }]
          : []),
        { href: "/admin/post-purchase", label: "Refunds and notifications" },
        ...(host ? [] : [checkIn]),
      ],
    });
  return groups;
}

/** The same places for the workspace menu. "Create event" is left out because
    it is something to do, not a place, and its button is on the host dashboard. */
export const workspaceGroups = (
  roles: Role[],
  payouts = false,
  aftercare = false,
) =>
  accountGroups(roles, payouts, aftercare).map((group) => ({
    ...group,
    links: group.links.filter(({ href }) => href !== "/host/events/new"),
  }));

/** The link a page belongs to: `/host/events/1` is part of `/host`. */
export function currentHref(path: string, groups: NavGroup[]) {
  const hrefs = groups.flatMap(({ links }) => links.map(({ href }) => href));
  // Promo campaigns have one address for the host and the administrators.
  const place = path.startsWith("/manage/")
    ? hrefs.includes("/admin/events")
      ? "/admin/events"
      : "/host"
    : path;
  return (
    hrefs
      .filter((href) => place === href || place.startsWith(`${href}/`))
      .sort((a, b) => b.length - a.length)[0] ?? null
  );
}
