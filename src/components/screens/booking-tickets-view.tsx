import Link from "next/link";
import { BookingAssistant } from "@/components/booking-assistant";
import { BookingCare } from "@/components/booking-care";
import { BookingComplaints } from "@/components/booking-complaints";
import type { TicketCard } from "@/components/ticket-cards";
import { TicketPage } from "@/components/ticket-page";
import type { BuyerComplaint } from "@/lib/complaints";
import type { EventLook } from "@/lib/events";
import type { BookingCare as Care } from "@/lib/post-purchase";

export function BookingTicketsView({
  id,
  cards,
  care,
  demo,
  method,
  event,
  complaints = null,
  assistant = false,
}: {
  id: string;
  cards: TicketCard[];
  care: Care | null;
  /** Whether payments work here at all. */
  demo: boolean;
  /** How it was paid. */
  method?: string | null;
  /** Null when the event is no longer public. */
  event: EventLook | null;
  /** Null on a database without them. */
  complaints?: BuyerComplaint[] | null;
  /** Whether the site has the chat. It answers only about an event that is
      published. */
  assistant?: boolean;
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
      method={method}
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
  const chat = assistant && event && care && (
    <BookingAssistant
      booking={id}
      slug={event.slug}
      title={cards[0].ticket.event_title}
      care={care}
      complaints={complaints}
    />
  );
  return (
    <TicketPage
      cards={cards}
      event={event}
      about={
        <Link
          href={`/checkout/${id}/receipt`}
          className="text-link mt-1 inline-flex min-h-9 items-center text-sm"
        >
          View receipt
        </Link>
      }
      declined={care?.schedule?.decision === "declined"}
      before={urgent && options}
      after={
        ((!urgent && options) || complaints || chat) && (
          <div className="space-y-12">
            {!urgent && options}
            {complaints && (
              <BookingComplaints booking={id} complaints={complaints} />
            )}
            {chat}
          </div>
        )
      }
    />
  );
}
