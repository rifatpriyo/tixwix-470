import Link from "next/link";
import { BookingCare } from "@/components/booking-care";
import type { TicketCard } from "@/components/ticket-cards";
import { TicketPage } from "@/components/ticket-page";
import type { EventLook } from "@/lib/events";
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
      passed={cards.flatMap(({ ticket: { id, status, transfer } }) =>
        status === "passed_on" || transfer?.passed_to ? [id] : [],
      )}
      offers={Object.fromEntries(
        cards.flatMap(({ ticket: { id, transfer } }) =>
          transfer?.offer ? [[id, transfer.offer.to_email]] : [],
        ),
      )}
    />
  );
  return (
    <TicketPage
      cards={cards}
      event={event}
      declined={care?.schedule?.decision === "declined"}
      before={urgent && options}
      after={!urgent && options}
    />
  );
}
