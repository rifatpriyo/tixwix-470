import Link from "next/link";
import { EventPoster } from "@/components/event-poster";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StubCard } from "@/components/ui/stub-card";
import { listed } from "@/lib/best-seats";
import { dhakaDay, dhakaTime, textLang, type EventLook } from "@/lib/events";
import { calledOff, daysAway, type MyBooking } from "@/lib/my-tickets";
import { cn } from "@/lib/utils";

/** "3 tickets: D4, D5 and D6", as far as it is known. */
function Admissions({ booking }: { booking: MyBooking }) {
  const usable = booking.tickets?.filter((t) => t.status !== "canceled");
  if (!usable?.length) return null;
  const names = [...new Set(usable.map(({ label }) => label))];
  return (
    <p className="mt-1 text-sm break-words">
      <span className="font-medium">
        {usable.length === 1 ? "1 ticket" : `${usable.length} tickets`}:
      </span>{" "}
      <span lang={textLang(names.join())}>{listed(names)}</span>
    </p>
  );
}

function TicketsLink({
  booking,
  className,
}: {
  booking: MyBooking;
  className: string;
}) {
  return (
    <Link href={`/checkout/${booking.id}/tickets`} className={className}>
      View tickets
      <span className="sr-only"> for {booking.event_title}</span>
    </Link>
  );
}

function NextBooking({
  booking,
  event,
  now,
}: {
  booking: MyBooking;
  event: EventLook | null;
  now: number;
}) {
  return (
    <StubCard
      data-category={event?.category}
      tail={
        <TicketsLink
          booking={booking}
          className={buttonVariants({
            size: "lg",
            className: "w-full sm:w-auto",
          })}
        />
      }
    >
      <div className="flex gap-5 sm:gap-8">
        {event && (
          <EventPoster
            event={event}
            sizes="(max-width: 640px) 96px, 192px"
            className="w-24 shrink-0 self-start sm:w-48"
          />
        )}
        <div className="min-w-0 sm:self-center">
          <p className="font-semibold text-event">
            {daysAway(booking.starts_at, now)}
          </p>
          <h3
            lang={textLang(booking.event_title)}
            className="mt-1 text-3xl break-words sm:text-5xl"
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
          </div>
        </div>
      </div>
    </StubCard>
  );
}

function BookingRow({
  booking,
  past = false,
}: {
  booking: MyBooking;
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
        ) : (
          <Admissions booking={booking} />
        )}
      </div>
      <TicketsLink
        booking={booking}
        className="text-link inline-flex min-h-11 items-center"
      />
    </li>
  );
}

export function MyTicketsView({
  upcoming,
  past,
  look,
  now,
  page,
  pages,
}: {
  /** Soonest first. */
  upcoming: MyBooking[];
  /** One page of the ones that are over, latest first. */
  past: MyBooking[];
  /** The event of the first upcoming booking that is still on. */
  look: EventLook | null;
  now: number;
  page: number;
  pages: number;
}) {
  const next = upcoming.find((booking) => !calledOff(booking));
  const later = upcoming.filter((booking) => booking !== next);
  return (
    <div className="page">
      <Link className="text-link" href="/dashboard">
        My account
      </Link>
      <h1 className="page-title mt-4">My tickets</h1>
      {!upcoming.length && !past.length && page === 1 ? (
        <EmptyState
          className="mt-8"
          title="No tickets yet"
          description="Tickets you buy are kept here, with the code for the door."
        >
          <Link href="/events" className={buttonVariants()}>
            Explore events
          </Link>
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="upcoming" className="mt-8">
            <h2 id="upcoming" className="mb-4 text-3xl">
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
          {(past.length > 0 || page > 1) && (
            <section aria-labelledby="past" className="mt-12">
              <h2 id="past" className="text-3xl">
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
      {(page > 1 || page < pages) && (
        <nav className="mt-6 flex gap-6" aria-label="Past ticket pages">
          {page > 1 && (
            <Link
              className="text-link inline-flex min-h-11 items-center"
              href={`?page=${page - 1}#past`}
            >
              Previous page
            </Link>
          )}
          {page < pages && (
            <Link
              className="text-link inline-flex min-h-11 items-center"
              href={`?page=${page + 1}#past`}
            >
              Next page
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
