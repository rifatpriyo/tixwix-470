import Link from "next/link";
import { Logo } from "@/components/logo";
import { testMode } from "@/lib/test-mode";

const columns = [
  {
    title: "Explore",
    links: [
      ["All events", "/events"],
      ["Concerts", "/events?category=concert"],
      ["Movies", "/events?category=movie"],
      ["Comedy", "/events?category=comedy"],
      ["Sports", "/events?category=sports"],
    ],
  },
  {
    title: "Your bookings",
    links: [
      ["Tickets", "/dashboard/tickets"],
      ["Waitlist", "/dashboard/waitlist"],
      ["Notifications", "/dashboard/notifications"],
    ],
  },
  {
    title: "For organizers",
    links: [["Apply to host", "/dashboard/host-application"]],
  },
  {
    title: "Support",
    links: [
      ["Help", "/help"],
      ["Terms", "/terms"],
      ["Privacy", "/privacy"],
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-10 border-t bg-card">
      <div className="mx-auto max-w-(--site-width) px-4 py-10 sm:px-8">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
          <div className="col-span-full lg:col-span-1">
            <Logo />
            <p className="mt-3 max-w-56 text-sm text-muted-foreground">
              Tickets for concerts, movies, comedy and sports in Bangladesh.
            </p>
          </div>
          {columns.map(({ title, links }) => (
            <nav key={title} aria-label={title}>
              <p className="mb-2 text-sm font-semibold">{title}</p>
              <ul>
                {links.map(([label, href]) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="inline-flex min-h-9 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="mt-8 border-t pt-5 text-sm text-muted-foreground">
          {testMode.site}
        </p>
      </div>
    </footer>
  );
}
