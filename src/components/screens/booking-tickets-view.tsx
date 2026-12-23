import Link from "next/link";
import { BookingCare } from "@/components/booking-care";
import { EventPoster } from "@/components/event-poster";
import { TicketCards, type TicketCard } from "@/components/ticket-cards";
import { dhakaDay, dhakaTime, textLang, type EventLook } from "@/lib/events";
import type { BookingCare as Care } from "@/lib/post-purchase";

export function BookingTicketsView({
  id,
  cards,
  care,
  demo,
  event,
}: {
  id: string;
  cards: TicketCard[];
  care: Care | null;
  demo: boolean;
  /** Null when the event is no longer public. */
  event: EventLook | null;
}) {
  if (!cards.length)
    return (
      <div className="page">
        <h1 className="page-title">Booking tickets</h1>
        <p className="mt-4">Tickets appear after payment confirmation.</p>
        <Link href={`/checkout/${id}`} className="text-link mt-4 inline-block">
          Back to checkout
        </Link>
      </div>
    );
  const [{ ticket }] = cards;
  // A decision that is waiting comes before the tickets it holds back.
  const urgent =
    care?.schedule?.decision === "pending" ||
    (care?.mode === "organizer_cancel" &&
      care.options.some(({ eligible }) => eligible));
  const options = care && (
    <BookingCare
      id={id}
      care={care}
      demo={demo}
      offers={Object.fromEntries(
        cards.flatMap(({ ticket: { id, transfer } }) =>
          transfer?.offer ? [[id, transfer.offer.to_email]] : [],
        ),
      )}
    />
  );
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
        </div>
      </header>
      {urgent && <div className="mt-8">{options}</div>}
      <section aria-label="Tickets" className="mt-8">
        {cards.some(({ qr }) => qr) && (
          <p className="mb-5">
            Each code lets one person in, once. Keep the codes to yourself until
            you are at the door.
          </p>
        )}
        <TicketCards cards={cards} category={event?.category} />
      </section>
      {!urgent && options && <div className="mt-12">{options}</div>}
    </div>
  );
}
