import Link from "next/link";
import { ExternalLinkIcon } from "@radix-ui/react-icons";
import { EventStatusBadge } from "@/components/event-status";
import { PageHeader } from "@/components/page-header";
import { ScrollStrip } from "@/components/scroll-strip";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { textLang, type EventDetail } from "@/lib/events";

/** The pages of one event under one title. */
export function EventFrame({
  event,
  current,
  admin = false,
  assistant = false,
  children,
}: {
  event: Pick<EventDetail, "id" | "slug" | "title" | "status" | "visibility">;
  current: "details" | "guests" | "knowledge" | "promos" | "operations";
  /** An administrator who does not host this event. */
  admin?: boolean;
  /** Whether this site has the assistant, and with it the page for its answers. */
  assistant?: boolean;
  children: React.ReactNode;
}) {
  const secret = event.visibility === "private";
  const pages = admin
    ? ([
        ["details", `/admin/events/${event.id}`, "Review"],
        ["promos", `/manage/events/${event.id}/promos`, "Promo campaigns"],
      ] as const)
    : ([
        ["details", `/host/events/${event.id}`, "Details"],
        ...(secret
          ? [["guests", `/host/events/${event.id}/guests`, "Guests"] as const]
          : []),
        ...(assistant
          ? [
              [
                "knowledge",
                `/host/events/${event.id}/knowledge`,
                "Questions and rules",
              ] as const,
            ]
          : []),
        ["promos", `/manage/events/${event.id}/promos`, "Promo campaigns"],
        [
          "operations",
          `/host/events/${event.id}/operations`,
          "Schedule and refund policy",
        ],
        ["door", `/check-in?event=${event.id}`, "Check in tickets"],
        ["report", `/host/reports?event=${event.id}`, "Report"],
      ] as const);
  return (
    <>
      <PageHeader
        title={event.title || "Untitled draft"}
        lang={textLang(event.title)}
        badge={
          <>
            <EventStatusBadge status={event.status} />
            {secret && <Badge variant="outline">Private</Badge>}
          </>
        }
        back={
          admin
            ? { href: "/admin/events", label: "Review events" }
            : { href: "/host", label: "All my events" }
        }
        actions={
          event.status === "published" && (
            <Link
              href={`/events/${event.slug}`}
              target="_blank"
              className={buttonVariants({ variant: "outline" })}
            >
              {secret ? "View event page" : "View public page"}
              <ExternalLinkIcon aria-label="(opens in a new tab)" />
            </Link>
          )
        }
        className="mb-5"
      />
      <nav aria-label="Pages of this event" className="mb-8 border-b">
        <ScrollStrip current={current} className="-mb-px">
          <ul className="flex">
            {pages.map(([name, href, label]) => (
              <li key={name} className="shrink-0">
                <Link
                  href={href}
                  aria-current={name === current ? "page" : undefined}
                  className="flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground -outline-offset-2 transition-colors hover:text-foreground aria-[current]:border-primary aria-[current]:text-foreground"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </ScrollStrip>
      </nav>
      {children}
    </>
  );
}
