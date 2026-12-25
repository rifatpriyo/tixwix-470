import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { HowWasIt } from "@/components/rate-event";
import { TicketOffers } from "@/components/ticket-offers";
import { Pages } from "@/components/pages";
import { EventPoster } from "@/components/event-poster";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StubCard } from "@/components/ui/stub-card";
import { listed } from "@/lib/best-seats";
import { dhakaDay, dhakaTime, textLang, type EventLook } from "@/lib/events";
import {
  calledOff,
  daysAway,
  isGiven,
  needsAnswer,
  ownTickets,
  passedOn,
  stillOn,
  type MyEntry,
} from "@/lib/my-tickets";
import type { Visit } from "@/lib/ratings";
import type { Transfer } from "@/lib/transfers";
import { cn } from "@/lib/utils";

/** "3 tickets: D4, D5 and D6. 1 passed on.", as far as it is known. */
function Admissions({ booking }: { booking: MyEntry }) {
  const usable = ownTickets(booking);
  if (!usable?.length) return null;
  const names = [...new Set(usable.map(({ label }) => label))];
  const passed = booking.tickets!.filter(
    ({ status }) => status === "passed_on",
  ).length;
  return (
    <p className="mt-1 text-sm break-words">
      <span className="font-medium">
        {usable.length === 1 ? "1 ticket" : `${usable.length} tickets`}:
      </span>{" "}
      <span lang={textLang(names.join())}>{listed(names)}</span>
      {passed > 0 && (
        <>
          . <span className="whitespace-nowrap">{passed} passed on.</span>
        </>
      )}
    </p>
  );
}

/** Who gave the tickets, on what this person did not buy. */
function From({ booking }: { booking: MyEntry }) {
  if (!isGiven(booking)) return null;
  const names = listed(booking.from);
  return (
    <p className="mt-1 text-sm break-words">
      {names ? (
        <>
          From <span lang={textLang(names)}>{names}</span>
        </>
      ) : (
        "Given to you"
      )}
    </p>
  );
}

/** The tickets are on hold until the visitor accepts the new date or asks for
    the money. Somebody who said no may still get a ticket back, and then only
    the money is left, so the words are true for both. */
function DateChanged({ booking }: { booking: MyEntry }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 rounded-lg bg-warning-soft px-3.5 py-1 text-sm text-warning-soft-foreground">
      <p className="py-1 font-medium">
        The date changed. Your tickets are on hold until you choose what to do.
      </p>
      <Link
        href={`/checkout/${booking.id}/tickets#booking-options`}
        className="inline-flex min-h-9 items-center rounded-sm font-semibold underline underline-offset-4"
      >
        Choose now
        <span className="sr-only"> for {booking.event_title}</span>
      </Link>
    </div>
  );
}

function TicketsLink({
  booking,
  className,
}: {
  booking: MyEntry;
  className: string;
}) {
  return (
    <Link
      href={
        isGiven(booking)
          ? `/tickets/${booking.id}`
          : `/checkout/${booking.id}/tickets`
      }
      className={className}
    >
      View tickets
      <span className="sr-only"> for {booking.event_title}</span>
    </Link>
  );
}

export function NextBooking({
  booking,
  event,
  now,
  compact = false,
}: {
  booking: MyEntry;
  event: EventLook | null;
  now: number;
  /** For the account page, where it shares the width. */
  compact?: boolean;
}) {
  return (
    <StubCard
      data-category={event?.category}
      tail={
        <TicketsLink
          booking={booking}
          className={buttonVariants({
            size: compact ? "default" : "lg",
            className: "w-full sm:w-auto",
          })}
        />
      }
    >
      <div className={cn("flex gap-5", !compact && "sm:gap-8")}>
        {event && (
          <EventPoster
            event={event}
            sizes="(max-width: 640px) 96px, 192px"
            className={cn(
              "w-24 shrink-0 self-start",
              compact ? "sm:w-32" : "sm:w-48",
            )}
          />
        )}
        <div className="min-w-0 sm:self-center">
          <p className="font-semibold text-event">
            {daysAway(booking.starts_at, now)}
          </p>
          <h3
            lang={textLang(booking.event_title)}
            className={cn(
              "mt-1 break-words",
              compact ? "text-2xl sm:text-3xl" : "text-3xl sm:text-5xl",
            )}
          >
            {booking.event_title}
          </h3>
          <p className="mt-3 font-medium tabular-nums">
            {dhakaDay(booking.starts_at)}, {dhakaTime(booking.starts_at)}{" "}
            <span className="font-normal text-muted-foreground">
              (Asia/Dhaka)
            </span>
          </p>
          <p lang={textLang(booking.venue_name)} className="subtle">
            {booking.venue_name}
          </p>
          <div className="mt-3">
            <Admissions booking={booking} />
            <From booking={booking} />
          </div>
          {needsAnswer(booking) && <DateChanged booking={booking} />}
        </div>
      </div>
    </StubCard>
  );
}

function BookingRow({
  booking,
  past = false,
}: {
  booking: MyEntry;
  past?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 py-5">
      <p
        className={cn(
          "w-full font-semibold tabular-nums sm:w-44",
          past && "font-medium text-muted-foreground",
        )}
      >
        {dhakaDay(booking.starts_at)}, {dhakaTime(booking.starts_at)}
      </p>
      <div className="min-w-0 flex-1 basis-56">
        <h3
          lang={textLang(booking.event_title)}
          className="text-xl break-words"
        >
          {booking.event_title}
        </h3>
        <p lang={textLang(booking.venue_name)} className="subtle">
          {booking.venue_name}
        </p>
        {calledOff(booking) ? (
          <Badge variant="destructive" className="mt-2">
            Canceled
          </Badge>
        ) : passedOn(booking) ? (
          <Badge variant="secondary" className="mt-2">
            Passed on
          </Badge>
        ) : (
          <Admissions booking={booking} />
        )}
        <From booking={booking} />
        {needsAnswer(booking) && <DateChanged booking={booking} />}
      </div>
      <TicketsLink
        booking={booking}
        className="text-link inline-flex min-h-11 items-center"
      />
    </li>
  );
}

export function MyTicketsView({
  offers,
  reviews,
  upcoming,
  past,
  look,
  now,
  page,
  pages,
}: {
  /** Tickets that other people want to give this person. */
  offers?: Transfer[];
  /** What they can review now, and the name that everybody would read. */
  reviews?: { visits: Visit[]; name: string } | null;
  /** Soonest first. */
  upcoming: MyEntry[];
  /** One page of the ones that are over, latest first. */
  past: MyEntry[];
  /** The event of the first upcoming booking that is still on. */
  look: EventLook | null;
  now: number;
  page: number;
  pages: number;
}) {
  const next = upcoming.find(stillOn);
  const later = upcoming.filter((booking) => booking !== next);
  return (
    <>
      <PageHeader title="My tickets" />
      <TicketOffers offers={offers} />
      {!upcoming.length && !past.length && page === 1 ? (
        <EmptyState
          title="No tickets yet"
          description="Tickets you buy or are given are kept here, with the code for the door."
        >
          <Link href="/events" className={buttonVariants()}>
            Explore events
          </Link>
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="upcoming">
            <h2 id="upcoming" className="mb-4 text-2xl">
              Upcoming
            </h2>
            {next && <NextBooking booking={next} event={look} now={now} />}
            {later.length > 0 && (
              <ul className="mt-4 divide-y">
                {later.map((booking) => (
                  <BookingRow key={booking.id} booking={booking} />
                ))}
              </ul>
            )}
            {!upcoming.length && (
              <p className="text-muted-foreground">
                Nothing coming up.{" "}
                <Link href="/events" className="text-link">
                  Explore events
                </Link>
              </p>
            )}
          </section>
          <HowWasIt {...reviews} />
          {(past.length > 0 || page > 1) && (
            <section aria-labelledby="past" className="mt-12">
              <h2 id="past" className="text-2xl">
                Past
              </h2>
              <ul className="mt-2 divide-y">
                {past.map((booking) => (
                  <BookingRow key={booking.id} booking={booking} past />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <Pages
        label="Past ticket pages"
        page={page}
        more={page < pages}
        href={(to) => `?page=${to}#past`}
      />
    </>
  );
}
