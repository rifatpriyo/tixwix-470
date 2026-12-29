/* eslint-disable @next/next/no-img-element -- The poster endpoint checks access and resizes. */
import {
  CalendarIcon,
  ExternalLinkIcon,
  PersonIcon,
  SewingPinIcon,
} from "@radix-ui/react-icons";
import { EventPoster } from "@/components/event-poster";
import { Invitation } from "@/components/invitation";
import { PosterAccent } from "@/components/poster-accent";
import { SeatBooking } from "@/components/seat-booking";
import { ShareButton } from "@/components/share-button";
import { TicketBar } from "@/components/ticket-bar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  bdt,
  dhakaDay,
  dhakaTime,
  fromPrice,
  posterUrl,
  saleNote,
  sessionClosed,
  textLang,
  venueName,
  type EventDetail,
} from "@/lib/events";
import type { Invitation as Invited } from "@/lib/guests";

function Fact({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="mt-1 shrink-0 text-event [&_svg]:size-[1.1rem]"
      >
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

export function EventView({
  event,
  seated,
  now,
  session,
  guest,
  preview,
  organizerAverage,
  assistant,
  reviews,
}: {
  event: EventDetail;
  /** True when the event has numbered seats to choose from. */
  seated: boolean;
  now: number;
  /** The session to start with, as the address gives it. */
  session?: string;
  /** For a private event: the visitor's invitation, or null for its host and
      for administrators, who can look but not buy. */
  guest?: Invited | null;
  /** For a reviewer: what stands where the public page sells tickets. Nothing
      on a preview leads anywhere or can be bought. */
  preview?: React.ReactNode;
  /** What people who were there gave this organizer, in one line. */
  organizerAverage?: React.ReactNode;
  /** Tells the chat which event this is, where the site has it. */
  assistant?: React.ReactNode;
  /** The section with reviews. Never on a preview. */
  reviews?: React.ReactNode;
}) {
  const Title = preview ? "h2" : "h1";
  const Heading = preview ? "h3" : "h2";
  const open = event.sessions
    .filter((session) => !sessionClosed(session, now))
    .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!));
  const next = open[0];
  const invited = guest?.state === "open";
  const action = invited
    ? "Answer the invitation"
    : seated
      ? "Choose seats"
      : "Choose tickets";
  /** Whether there is something to do for this visitor further down. */
  const leads = !!next && (event.visibility !== "private" || !!guest);
  const booking = <SeatBooking event={event} now={now} wanted={session} />;
  const price = fromPrice(event, now);
  const { venue } = event;
  const address =
    venue && [venue.address, venue.city].filter(Boolean).join(", ");
  return (
    <>
      <PosterAccent
        category={event.category}
        className="@container relative isolate overflow-hidden bg-background text-foreground"
      >
        {event.poster && (
          <div aria-hidden className="poster-backdrop">
            <img src={posterUrl(event, 320)} alt="" />
          </div>
        )}
        <div className="mx-auto grid max-w-6xl items-center gap-x-12 gap-y-6 px-4 pt-6 pb-10 @lg:px-8 @xl:grid-cols-[minmax(0,14rem)_1fr] @3xl:grid-cols-[minmax(0,20rem)_1fr] @3xl:py-14">
          <EventPoster
            event={event}
            morph={!preview}
            priority
            fit="contain"
            alt={`${event.title || "Event"} poster`}
            sizes="(max-width: 768px) 208px, 320px"
            className="mx-auto w-52 shadow-overlay @xl:w-full"
          />
          <div className="min-w-0">
            {event.visibility === "private" && (
              <Badge variant="outline" className="mb-2">
                Private event
              </Badge>
            )}
            {event.category !== "other" && (
              <p className="font-semibold capitalize text-event">
                {event.category}
              </p>
            )}
            <Title
              lang={textLang(event.title)}
              className="page-title mt-1 break-words @5xl:text-6xl"
            >
              {event.title || "Untitled draft"}
            </Title>
            <ul className="mt-6 space-y-4">
              <Fact icon={<CalendarIcon />}>
                {next ? (
                  <>
                    <p className="font-semibold tabular-nums">
                      {dhakaDay(next.starts_at)}, {dhakaTime(next.starts_at)} to{" "}
                      {dhakaTime(next.ends_at)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Dhaka time
                      {open.length > 1 &&
                        `. ${open.length - 1} more ${open.length === 2 ? "session" : "sessions"} to choose from`}
                    </p>
                  </>
                ) : (
                  <p className="font-semibold">
                    No session is open for booking.
                  </p>
                )}
              </Fact>
              {venue && (
                <Fact icon={<SewingPinIcon />}>
                  <p lang={textLang(venue.name)} className="font-semibold">
                    {venueName(venue)}
                  </p>
                  <p
                    lang={textLang(address!)}
                    className="text-sm text-muted-foreground"
                  >
                    {address}
                  </p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${address}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link inline-flex min-h-9 items-center gap-1.5 text-sm"
                  >
                    Get directions
                    <ExternalLinkIcon aria-label="(opens Google Maps in a new tab)" />
                  </a>
                </Fact>
              )}
              <Fact icon={<PersonIcon />}>
                <p>
                  <span className="text-muted-foreground">Organized by</span>{" "}
                  <span lang={textLang(event.organizer_name)}>
                    {event.organizer_name}
                  </span>
                </p>
                {!preview && organizerAverage}
              </Fact>
            </ul>
            <div
              hidden={!!preview}
              className="mt-7 flex flex-wrap items-center gap-3 [&[hidden]]:hidden"
            >
              {leads && (
                <a
                  href="#tickets"
                  className={buttonVariants({
                    size: "lg",
                    className: "max-md:hidden",
                  })}
                >
                  {action}
                </a>
              )}
              <ShareButton title={event.title} />
              <p className="font-semibold tabular-nums max-md:hidden">
                {price}
              </p>
            </div>
          </div>
        </div>
      </PosterAccent>
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-8">
        <div className="@container">
          <div className="grid gap-10 py-10 @2xl:grid-cols-[1.7fr_1fr] @2xl:gap-14">
            <section aria-labelledby="about">
              <Heading id="about" className="mb-3 text-3xl">
                About
              </Heading>
              <p
                className="max-w-prose whitespace-pre-wrap break-words"
                lang={textLang(event.description)}
              >
                {event.description || "No description yet."}
              </p>
            </section>
            <section aria-labelledby="prices">
              <Heading id="prices" className="mb-3 text-3xl">
                Tickets
              </Heading>
              <ul className="divide-y border-y">
                {event.tickets.map((ticket) => {
                  const note = saleNote(ticket, now);
                  return (
                    <li key={ticket.id} className="py-3 tabular-nums">
                      <p lang={textLang(ticket.name)} className="font-medium">
                        {ticket.name} · {bdt(ticket.price_minor)}
                      </p>
                      {note && <p className="subtle">{note}</p>}
                    </li>
                  );
                })}
              </ul>
              {!!event.customer_limit && (
                <p className="subtle mt-3">
                  Up to {event.customer_limit}{" "}
                  {event.customer_limit === 1 ? "ticket" : "tickets"} for each
                  customer{event.sessions.length > 1 && ", over all showtimes"}.
                </p>
              )}
            </section>
          </div>
        </div>
        {preview ?? (
          <>
            {guest ? (
              <Invitation invitation={guest}>{booking}</Invitation>
            ) : event.visibility === "private" ? (
              <section id="tickets" aria-labelledby="tickets-title">
                <h2 id="tickets-title" className="mb-3 text-3xl">
                  Only for guests
                </h2>
                <p className="max-w-prose text-muted-foreground">
                  This event is private. Only guests who accepted an invitation
                  can buy tickets, and you do not have one.
                </p>
              </section>
            ) : (
              booking
            )}
            {assistant}
            {reviews}
          </>
        )}
      </div>
      {leads && !preview && <TicketBar price={price} action={action} />}
    </>
  );
}
