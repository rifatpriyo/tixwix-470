import Link from "next/link";
import { EventHistory } from "@/components/event-history";
import { EventReviewForm } from "@/components/event-review-form";
import { EventStatusBadge } from "@/components/event-status";
import { PageHeader } from "@/components/page-header";
import { HallReview } from "@/components/hall-review";
import { ReviewSplit, type QueueItem } from "@/components/review-queue";
import { EventView } from "@/components/screens/event-view";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { RecordTable } from "@/components/ui/record-table";
import { reviewNotes } from "@/lib/event-review";
import {
  bdt,
  dhakaDate,
  dhakaDay,
  textLang,
  type EventDetail,
  type EventReview,
} from "@/lib/events";
import type { SeatingLayout } from "@/lib/seating";

export const eventQueueItem = (event: EventDetail): QueueItem => ({
  id: event.id,
  href: `/admin/events/${event.id}`,
  title: event.title || "Untitled draft",
  lang: textLang(event.title),
  note: `Since ${dhakaDay(event.updated_at)}`,
});

export function AdminEventView({
  event,
  numbered,
  hall = null,
  reviews,
  queue,
  total,
  now,
}: {
  event: EventDetail;
  /** The ticket category with numbered seats, if there is one. */
  numbered: string | null;
  /** The whole hall, or null where the database has no sections yet. */
  hall?: SeatingLayout | null;
  reviews: EventReview[];
  queue: EventDetail[];
  total: number;
  now: number;
}) {
  const pending = event.status === "pending_review";
  const notes = pending ? reviewNotes(event, now) : [];
  const items = queue.map(eventQueueItem);
  const seated = new Set(
    hall
      ? hall.categories
          .filter(({ kind }) => kind === "numbered")
          .map(({ id }) => id)
      : [numbered],
  );
  const links = [
    [`/manage/events/${event.id}/promos`, "Promo campaigns"],
    ...(event.status === "published"
      ? [
          [`/events/${event.slug}`, "Public page"],
          [`/check-in?event=${event.id}`, "Check in tickets"],
        ]
      : []),
  ];
  return (
    <>
      <PageHeader
        title="Review event"
        badge={<EventStatusBadge status={event.status} />}
        className="mb-6"
      />
      <ReviewSplit
        queue={items}
        total={total}
        current={event.id}
        all={{ href: "/admin/events", label: "All events" }}
      >
        {notes.length > 0 && (
          <Notice tone="warning" className="mb-6">
            <p className="font-medium">Worth a look</p>
            <ul className="list-disc pl-4">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </Notice>
        )}
        <figure>
          <figcaption className="subtle mb-2">
            {event.status === "published"
              ? "What customers see"
              : "What customers would see"}
          </figcaption>
          <div className="overflow-hidden rounded-xl border">
            <EventView
              event={event}
              seated={!!numbered}
              now={now}
              preview={
                hall?.sections.length ? (
                  <HallReview hall={hall} category={event.category} />
                ) : (
                  <p className="rounded-lg border border-dashed border-input p-4 text-sm text-muted-foreground">
                    Customers choose their{" "}
                    {numbered ? "seats in the hall and on the map" : "tickets"}{" "}
                    here.
                    {numbered &&
                      !(event.status === "published") &&
                      " The seats cannot be shown before the event is live."}
                  </p>
                )
              }
            />
          </div>
        </figure>
        <div className="mt-10 space-y-10">
          <section aria-labelledby="sessions">
            <h2 id="sessions" className="mb-3 text-2xl">
              Every session
            </h2>
            <RecordTable
              label="Sessions"
              rows={[...event.sessions].sort(
                // A session without a start comes last.
                (a, b) =>
                  Date.parse(a.starts_at ?? "9999-01-01") -
                  Date.parse(b.starts_at ?? "9999-01-01"),
              )}
              rowKey={({ id }) => id}
              columns={[
                {
                  name: "Starts (Asia/Dhaka)",
                  cell: ({ starts_at }) => (
                    <span className="font-medium tabular-nums">
                      {dhakaDate(starts_at)}
                    </span>
                  ),
                },
                {
                  name: "Ends",
                  cell: ({ ends_at }) => dhakaDate(ends_at),
                },
                {
                  name: "State",
                  cell: ({ canceled_at, ends_at }) =>
                    canceled_at ? (
                      <Badge variant="destructive">Canceled</Badge>
                    ) : ends_at && Date.parse(ends_at) <= now ? (
                      <Badge variant="secondary">Over</Badge>
                    ) : (
                      <Badge variant="outline">Planned</Badge>
                    ),
                },
              ]}
            />
          </section>
          <section aria-labelledby="capacity">
            <h2 id="capacity" className="mb-3 text-2xl">
              Tickets and capacity
            </h2>
            <RecordTable
              label="Tickets and capacity"
              rows={event.tickets}
              rowKey={({ id }) => id}
              columns={[
                {
                  name: "Ticket category",
                  cell: ({ name }) => (
                    <span lang={textLang(name)} className="font-medium">
                      {name || "No name"}
                    </span>
                  ),
                },
                {
                  name: "Kind",
                  cell: ({ id }) =>
                    seated.has(id) ? "Numbered seats" : "General admission",
                },
                {
                  name: "Price",
                  end: true,
                  cell: ({ price_minor }) => bdt(price_minor),
                },
                {
                  name: "Capacity",
                  end: true,
                  cell: ({ capacity }) => capacity ?? "Not set",
                },
              ]}
            />
          </section>
          <EventHistory reviews={reviews} hostId={event.host_id} />
          <ul className="flex flex-wrap gap-x-6">
            {links.map(([href, label]) => (
              <li key={href}>
                <Link
                  href={href}
                  className="text-link inline-flex min-h-11 items-center text-sm"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <EventReviewForm
          key={event.id}
          id={event.id}
          version={event.version}
          pending={pending}
          next={items.find(({ id }) => id !== event.id) ?? null}
        />
      </ReviewSplit>
    </>
  );
}
