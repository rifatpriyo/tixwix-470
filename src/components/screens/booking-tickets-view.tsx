import Image from "next/image";
import Link from "next/link";
import { BookingCare } from "@/components/booking-care";
import { buttonVariants } from "@/components/ui/button";
import { admissionLabel, ticketCode, type Ticket } from "@/lib/checkout";
import { dhakaDate, textLang } from "@/lib/events";
import type { BookingCare as Care } from "@/lib/post-purchase";

export function BookingTicketsView({
  id,
  cards,
  care,
  demo,
}: {
  id: string;
  cards: { ticket: Ticket; qr: string | null }[];
  care: Care | null;
  demo: boolean;
}) {
  return (
    <div className="page">
      <Link href={`/checkout/${id}`} className="text-link">
        Back to checkout
      </Link>
      <h1 className="page-title mt-4">Booking tickets</h1>
      {cards.length ? (
        <>
          <p
            className="mt-3 text-lg font-medium"
            lang={textLang(cards[0].ticket.event_title)}
          >
            {cards[0].ticket.event_title}
          </p>
          <p className="subtle">
            {cards[0].ticket.venue_name} ·{" "}
            {dhakaDate(cards[0].ticket.starts_at)} (Asia/Dhaka)
          </p>
          <p className="mt-4 text-sm">
            Show one QR code per guest. Keep your codes private until admission.
          </p>
        </>
      ) : (
        <p className="mt-4">Tickets appear after payment confirmation.</p>
      )}
      {care && <BookingCare id={id} care={care} demo={demo} />}
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ ticket, qr }, index) => (
          <article
            key={ticket.id}
            className="panel flex flex-col items-start gap-2"
          >
            <h2 className="text-lg">{admissionLabel(ticket)}</h2>
            {ticket.is_numbered && (
              <p className="subtle">{ticket.category_name}</p>
            )}
            {ticket.status === "canceled" && (
              <p className="text-destructive">Canceled</p>
            )}
            {ticket.status === "refund_pending" && <p>Refund in progress</p>}
            {ticket.status === "schedule_hold" && (
              <p>Admission paused for the schedule change</p>
            )}
            {ticket.checked_in_at && (
              <p className="subtle">
                Checked in {dhakaDate(ticket.checked_in_at)} (Asia/Dhaka)
              </p>
            )}
            {qr && (
              <>
                <Image
                  src={qr}
                  unoptimized
                  alt={`Admission QR for ${admissionLabel(ticket)}`}
                  width={384}
                  height={384}
                  className="mx-auto h-auto w-full max-w-52"
                />
                <p className="w-full break-all text-center font-mono text-sm">
                  {ticketCode(ticket.code)}
                </p>
                <a
                  href={`/api/tickets/${ticket.id}/download`}
                  download
                  aria-label={`Download ticket ${index + 1}`}
                  className={`${buttonVariants({ variant: "outline" })} mt-3`}
                >
                  Download ticket
                </a>
              </>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
