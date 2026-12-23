import Link from "next/link";
import { EventPoster } from "@/components/event-poster";
import { TicketCards, type TicketCard } from "@/components/ticket-cards";
import { dhakaDay, dhakaTime, textLang, type EventLook } from "@/lib/events";

/** Tickets for one session, under the name of their event. */
export function TicketPage({
  cards,
  event,
  about,
  before,
  after,
  declined,
}: {
  /** At least one. */
  cards: TicketCard[];
  /** Null when the event is no longer public. */
  event: EventLook | null;
  /** One more line under the date and the venue. */
  about?: React.ReactNode;
  before?: React.ReactNode;
  after?: React.ReactNode;
  /** The buyer said no to a new date. */
  declined?: boolean;
}) {
  const [{ ticket }] = cards;
  return (
    <div className="page" data-category={event?.category}>
      <Link href="/dashboard/tickets" className="text-link">
        My tickets
      </Link>
      <header className="mt-6 flex items-center gap-5 sm:gap-7">
        {event && (
          <EventPoster
            event={event}
            sizes="112px"
            className="w-20 shrink-0 sm:w-28"
          />
        )}
        <div className="min-w-0">
          <h1
            lang={textLang(ticket.event_title)}
            className="page-title break-words"
          >
            {ticket.event_title}
          </h1>
          <p className="mt-2 font-medium tabular-nums">
            {dhakaDay(ticket.starts_at)}, {dhakaTime(ticket.starts_at)}{" "}
            <span className="font-normal text-muted-foreground">
              (Asia/Dhaka)
            </span>
          </p>
          <p lang={textLang(ticket.venue_name)} className="subtle">
            {ticket.venue_name}
          </p>
          {about}
        </div>
      </header>
      {before && <div className="mt-8">{before}</div>}
      <section aria-label="Tickets" className="mt-8">
        {cards.some(({ qr }) => qr) && (
          <p className="mb-5">
            Each code lets one person in, once. Keep the codes to yourself until
            you are at the door.
          </p>
        )}
        <TicketCards
          cards={cards}
          category={event?.category}
          declined={declined}
        />
      </section>
      {after && <div className="mt-12">{after}</div>}
    </div>
  );
}
