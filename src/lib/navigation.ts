import type { Role } from "@/lib/domain";

export type NavViewer = { email: string; roles: Role[] };
export type NavGroup = {
  title: string;
  links: { href: string; label: string }[];
};
/** Links for the account menu, grouped by what the person can do. This only
    decides what to show. Every page checks access again on the server. */
export function accountGroups(roles: Role[]): NavGroup[] {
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
              { href: "/dashboard/waitlist", label: "My waitlist" },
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
        { href: "/admin/payments", label: "Payment reconciliation" },
        { href: "/admin/post-purchase", label: "Refunds and notifications" },
        ...(host ? [] : [checkIn]),
      ],
    });
  return groups;
}
