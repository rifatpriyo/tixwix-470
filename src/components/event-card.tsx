import Link from "next/link";
import { CalendarIcon } from "@radix-ui/react-icons";
import { EventPoster } from "@/components/event-poster";
import { LinkPending } from "@/components/link-pending";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { sessionToShow, type DateRange } from "@/lib/catalogue";
import {
  dhakaDay,
  dhakaTime,
  fromPrice,
  textLang,
  type EventDetail,
} from "@/lib/events";

/** One link. Beside its poster on a phone, under it from `sm` up. Date and
    price keep the same place in every card, so they compare down a column. */
export function EventCard({
  event,
  heading: Heading = "h2",
  range = null,
  morph = true,
}: {
  event: EventDetail;
  heading?: "h2" | "h3";
  /** Shows the session that matched these days instead of the next one. */
  range?: DateRange | null;
  /** False when another poster of this event on the page already moves. */
  morph?: boolean;
}) {
  const start = sessionToShow(event, range);
  const place = [event.venue?.name, event.venue?.city].filter(Boolean);
  return (
    <Link
      href={`/events/${event.slug}`}
      data-category={event.category}
      className="group grid grid-cols-[6.5rem_1fr] gap-4 rounded-xl sm:flex sm:flex-col sm:gap-3"
    >
      <LinkPending />
      <span className="relative block">
        <EventPoster
          event={event}
          morph={morph}
          sizes="(max-width: 640px) 104px, 260px"
          className="transition-transform duration-250 group-hover:-translate-y-1 group-hover:shadow-raised"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-semibold text-event tabular-nums">
          {start ? `${dhakaDay(start)}, ${dhakaTime(start)}` : dhakaDay(null)}
        </span>
        <Heading
          lang={textLang(event.title)}
          className="line-clamp-2 text-xl decoration-2 underline-offset-4 group-hover:underline"
        >
          {event.title}
        </Heading>
        <span className="line-clamp-2 text-sm text-muted-foreground">
          {event.category !== "other" && (
            <span className="capitalize">{event.category} · </span>
          )}
          <span lang={textLang(place.join())}>{place.join(", ")}</span>
        </span>
        <span className="mt-auto flex flex-wrap items-center gap-2 pt-1.5">
          <span className="font-semibold tabular-nums">{fromPrice(event)}</span>
          {event.booking === "sold_out" && (
            <Badge variant="destructive">Sold out</Badge>
          )}
          {event.booking === "closed" && (
            <Badge variant="secondary">Booking closed</Badge>
          )}
        </span>
      </span>
    </Link>
  );
}

export function EventCards({
  events,
  still,
  ...card
}: {
  events: EventDetail[];
  /** Events whose poster already moves from elsewhere on the page. */
  still?: Set<string>;
  heading?: "h2" | "h3";
  range?: DateRange | null;
}) {
  return events.length ? (
    <ul className="grid gap-x-6 gap-y-7 sm:grid-cols-3 sm:gap-y-10 lg:grid-cols-4">
      {events.map((event) => (
        <li key={event.id} className="flex flex-col *:flex-1">
          <EventCard event={event} morph={!still?.has(event.id)} {...card} />
        </li>
      ))}
    </ul>
  ) : (
    <EmptyState
      icon={<CalendarIcon />}
      title="No events found"
      description="Try a different search or check back for newly published events."
    />
  );
}
