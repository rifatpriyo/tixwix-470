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
import { cn } from "@/lib/utils";

const cardLayout =
  "group grid grid-cols-[6.5rem_1fr] gap-4 rounded-xl sm:flex sm:flex-col sm:gap-3";

/** What a card shows. Date and price keep the same place in every card, so they
    compare down a column. */
function CardFace({
  event,
  heading: Heading = "h2",
  range = null,
  morph = false,
  priority = false,
  poster,
}: {
  event: EventDetail;
  heading?: "h2" | "h3";
  range?: DateRange | null;
  morph?: boolean;
  priority?: boolean;
  poster?: string | null;
}) {
  const start = sessionToShow(event, range);
  const place = [event.venue?.name, event.venue?.city].filter(Boolean);
  return (
    <>
      <span className="relative block">
        <EventPoster
          event={event}
          morph={morph}
          priority={priority}
          src={poster}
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
          className="line-clamp-2 text-xl break-words decoration-2 underline-offset-4 group-hover:underline"
        >
          {event.title}
        </Heading>
        <span className="line-clamp-2 text-sm text-muted-foreground">
          {event.category !== "other" && (
            <span className="capitalize">
              {event.category}
              {place.length > 0 && " · "}
            </span>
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
    </>
  );
}

/** The card without its link, for an event that is not public yet. */
export function CardPreview({
  event,
  poster,
}: {
  event: EventDetail;
  /** A picture that has not been saved yet. */
  poster?: string | null;
}) {
  return (
    <div data-category={event.category} className={cardLayout}>
      <CardFace event={event} heading="h3" poster={poster} />
    </div>
  );
}

/** One link. Beside its poster on a phone, under it from `sm` up. */
export function EventCard({
  event,
  heading,
  range,
  morph = true,
  priority,
}: {
  event: EventDetail;
  heading?: "h2" | "h3";
  /** Shows the session that matched these days instead of the next one. */
  range?: DateRange | null;
  /** False when another poster of this event on the page already moves. */
  morph?: boolean;
  /** In view as soon as the page opens, so its poster should not wait. */
  priority?: boolean;
}) {
  return (
    <Link
      href={`/events/${event.slug}`}
      data-category={event.category}
      className={cardLayout}
    >
      <LinkPending />
      <CardFace
        event={event}
        heading={heading}
        range={range}
        morph={morph}
        priority={priority}
      />
    </Link>
  );
}

export function EventCards({
  events,
  still,
  oneRow = false,
  first = 0,
  ...card
}: {
  events: EventDetail[];
  /** Events whose poster already moves from elsewhere on the page. */
  still?: Set<string>;
  /** Leaves out a fourth card where three fit, instead of a row of one. Only
      for a list that is cut short anyway. */
  oneRow?: boolean;
  /** How many of the cards are in view as soon as the page opens. */
  first?: number;
  heading?: "h2" | "h3";
  range?: DateRange | null;
}) {
  return events.length ? (
    <ul
      className={cn(
        "grid gap-x-6 gap-y-7 sm:grid-cols-3 sm:gap-y-10 lg:grid-cols-4",
        oneRow && "sm:max-lg:*:nth-4:hidden",
      )}
    >
      {events.map((event, index) => (
        <li key={event.id} className="flex flex-col *:flex-1">
          <EventCard
            event={event}
            morph={!still?.has(event.id)}
            priority={index < first}
            {...card}
          />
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
