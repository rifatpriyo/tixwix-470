import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@radix-ui/react-icons";
import { EventCards } from "@/components/event-card";
import { Hero, type HeroEvent } from "@/components/hero";
import { SeatViewArt } from "@/components/seat-view-art";
import { buttonVariants } from "@/components/ui/button";
import { splitByWeek } from "@/lib/catalogue";
import { textLang, type EventDetail } from "@/lib/events";

const browse = [
  ["concert", "Concerts"],
  ["movie", "Movies"],
  ["comedy", "Comedy"],
  ["sports", "Sports"],
  ["other", "Everything else"],
];
const rowLength = 4;
const everything = { href: "/events", label: "Explore all events" };

/** Only what the hero shows is sent to the browser again. */
const heroEvent = (event: EventDetail): HeroEvent => ({
  id: event.id,
  slug: event.slug,
  title: event.title,
  category: event.category,
  version: event.version,
  poster: event.poster,
  venue: event.venue,
  next_session: event.next_session,
  starting_price: event.starting_price,
  tickets: event.tickets,
});

function EmptyStage({ failed }: { failed: boolean }) {
  return (
    <section
      data-theme="dark"
      className="relative isolate overflow-hidden bg-background text-foreground"
    >
      <Image
        src="/concert.png"
        alt=""
        fill
        priority
        sizes="100vw"
        className="-z-10 object-cover object-[50%_72%] opacity-45"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-background via-background/60 to-background/30" />
      <div className="mx-auto max-w-6xl px-4 pt-24 pb-14 sm:px-8 sm:pt-36">
        <h1 className="page-title text-[clamp(2.9rem,8.4vw,6.75rem)] leading-[.98]">
          Be part of something live.
        </h1>
        <p
          role={failed ? "alert" : undefined}
          className="mt-5 max-w-md text-lg"
        >
          {failed
            ? "Events are temporarily unavailable. Please try again."
            : "Nothing is on sale right now. New events appear here as soon as they are published."}
        </p>
      </div>
    </section>
  );
}
function EventRow({
  title,
  events,
  still,
  link,
}: {
  title: string;
  events: EventDetail[];
  still: Set<string>;
  link?: { href: string; label: string } | false;
}) {
  return (
    <section className="py-10 sm:py-12">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-3xl sm:text-4xl">{title}</h2>
        {link && (
          <Link
            href={link.href}
            className="text-link inline-flex min-h-11 items-center"
          >
            {link.label}
          </Link>
        )}
      </div>
      <EventCards
        events={events.slice(0, rowLength)}
        heading="h3"
        still={still}
        oneRow={events.length > rowLength}
      />
    </section>
  );
}

export function HomeView({
  events,
  seated = [],
  fullSearch = false,
  failed,
}: {
  /** Soonest first, as the catalogue returns them. */
  events: EventDetail[];
  /** Ids of events with numbered seats. */
  seated?: string[];
  /** False while the database cannot search a range of dates. */
  fullSearch?: boolean;
  failed: boolean;
}) {
  // "Get tickets" must be true, so an event known to be full waits below.
  const open = events.filter(({ booking = "open" }) => booking === "open");
  const onStage = (open.length ? open : events).slice(0, 9);
  const staged = new Set(
    (onStage.length > 2 ? onStage : onStage.slice(0, 1)).map(({ id }) => id),
  );
  const { week, later } = splitByWeek(events);
  const mapped = open.find(({ id }) => seated.includes(id));
  return (
    <>
      {onStage.length ? (
        <Hero events={onStage.map(heroEvent)} />
      ) : (
        <EmptyStage failed={failed} />
      )}
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-8">
        {week.length > 0 && (
          <EventRow
            title="This week"
            events={week}
            still={staged}
            link={
              fullSearch && week.length > rowLength
                ? { href: "/events?when=week", label: "All events this week" }
                : !later.length && everything
            }
          />
        )}
        {events.length > 0 && (
          <nav
            aria-labelledby="categories"
            className="border-y py-8 first:mt-8 sm:py-10 sm:first:mt-12"
          >
            <h2 id="categories" className="sr-only">
              Browse by category
            </h2>
            <ul className="flex flex-wrap gap-x-8 gap-y-1 sm:justify-between">
              {browse.map(([category, label]) => (
                <li key={category} data-category={category}>
                  <Link
                    href={`/events?category=${category}`}
                    className="inline-flex min-h-12 items-center rounded-md font-display text-3xl font-bold text-event decoration-3 underline-offset-8 [font-stretch:80%] hover:underline sm:text-4xl"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {later.length > 0 && (
          <EventRow
            title="Coming up"
            events={later}
            still={staged}
            link={everything}
          />
        )}
        {mapped && (
          <section
            data-theme="dark"
            data-category={mapped.category}
            className="my-10 grid overflow-hidden rounded-2xl bg-card text-foreground md:grid-cols-[1fr_1.25fr]"
          >
            <div className="flex flex-col items-start justify-center gap-4 p-6 sm:p-10">
              <h2 className="text-3xl sm:text-4xl">
                See the stage from your seat
              </h2>
              <p className="max-w-sm text-muted-foreground">
                Pick a seat on the map, then open an approximate 3D view from it
                before you pay.
              </p>
              <Link
                href={`/events/${mapped.slug}#tickets`}
                className={buttonVariants({
                  variant: "outline",
                  className: "h-auto min-h-11 py-2 whitespace-normal",
                })}
              >
                <span>
                  Try it with{" "}
                  <span lang={textLang(mapped.title)}>{mapped.title}</span>
                </span>
              </Link>
            </div>
            <SeatViewArt className="h-56 w-full md:h-full md:min-h-80" />
          </section>
        )}
        <section className="flex flex-col items-start gap-5 py-10 sm:py-14 md:flex-row md:items-center md:justify-between md:gap-10">
          <div>
            <h2 className="text-3xl sm:text-4xl">Hosting something?</h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              Apply once. After approval you can publish events, sell tickets
              and check people in with your phone.
            </p>
          </div>
          <Link
            href="/dashboard/host-application"
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            Become a host
            <ArrowRightIcon />
          </Link>
        </section>
      </div>
    </>
  );
}
