import Link from "next/link";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import { EventPoster } from "@/components/event-poster";
import { EventStatusBadge } from "@/components/event-status";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { Filters } from "@/components/review-queue";
import { EmptyState } from "@/components/ui/empty-state";
import { reviewFilters } from "@/lib/event-review";
import {
  dhakaDate,
  dhakaDay,
  dhakaTime,
  textLang,
  type EventDetail,
  type EventStatus,
} from "@/lib/events";

export function AdminEventsView({
  events,
  total,
  status,
  page = 1,
}: {
  events: EventDetail[];
  total: number;
  status: EventStatus | "all";
  page?: number;
}) {
  const waiting = status === "pending_review";
  return (
    <>
      <PageHeader title="Review events" />
      <Filters
        label="Filter events by status"
        items={reviewFilters.map((filter) => ({
          href:
            filter.status === "pending_review"
              ? "/admin/events"
              : `/admin/events?status=${filter.status}`,
          label: filter.label,
          current: filter.status === status,
        }))}
      />
      {events.length ? (
        <>
          <p className="subtle mb-2">
            {total === 1 ? "1 event" : `${total} events`}
            {waiting && ", oldest first"}
          </p>
          <ul className="divide-y border-y">
            {events.map((event) => (
              <li
                key={event.id}
                className="relative flex flex-wrap items-center gap-x-5 gap-y-2 py-4 transition-colors hover:bg-accent sm:px-2"
              >
                <EventPoster
                  event={event}
                  sizes="56px"
                  className="w-12 shrink-0 self-start rounded-md sm:w-14"
                />
                <div className="min-w-0 flex-1 basis-52">
                  <h2
                    lang={textLang(event.title)}
                    className="text-lg break-words"
                  >
                    <Link
                      href={`/admin/events/${event.id}`}
                      // The whole row leads to the event.
                      className="after:absolute after:inset-0"
                    >
                      {event.title || "Untitled draft"}
                    </Link>
                  </h2>
                  <p className="subtle break-words">
                    {event.category && (
                      <span className="capitalize">{event.category}</span>
                    )}
                    {event.category ? " by " : "By "}
                    <span lang={textLang(event.organizer_name)}>
                      {event.organizer_name}
                    </span>
                  </p>
                </div>
                <div className="text-sm tabular-nums sm:text-right">
                  <p>
                    {event.next_session
                      ? `First session ${dhakaDay(event.next_session)}, ${dhakaTime(event.next_session)}`
                      : "No session to come"}
                  </p>
                  <p className="text-muted-foreground">
                    {waiting ? "Submitted" : "Changed"}{" "}
                    {dhakaDate(event.updated_at)}
                  </p>
                </div>
                {status === "all" && <EventStatusBadge status={event.status} />}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          icon={<CheckCircledIcon />}
          title={waiting ? "Nothing to review" : "No events with this status"}
          description={
            waiting
              ? "Events appear here when a host submits them, oldest first."
              : undefined
          }
        />
      )}
      <Pages
        label="Event list pages"
        page={page}
        more={page * 20 < total}
        href={(to) => `/admin/events?status=${status}&page=${to}`}
      />
    </>
  );
}
