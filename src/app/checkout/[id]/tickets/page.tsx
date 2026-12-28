import { BookingTicketsView } from "@/components/screens/booking-tickets-view";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { PostPurchaseService } from "@/services/post-purchase";
import { demoPaymentsEnabled } from "@/services/demo-payments";
import { notFound } from "next/navigation";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { ticketQr } from "@/lib/ticket-document";
import { AftercareRepository } from "@/repositories/aftercare";
import { CheckoutRepository } from "@/repositories/checkout";
import { ReservationRepository } from "@/repositories/reservations";
import { AftercareService, unlessMissing } from "@/services/aftercare";
import { showsAssistant } from "@/services/assistant";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";
import { eventLook } from "@/services/event-look";
import { ReservationService } from "@/services/reservations";

export const metadata = { title: "Booking tickets" };

export default async function BookingTickets({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("customer");
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) notFound();
  const id = parsed.data;
  const service = new CheckoutService(new CheckoutRepository(db), viewer);
  const tickets = await service.bookingTickets(id).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  const cards = await Promise.all(
    tickets.map(async (ticket) => ({
      ticket,
      qr: ticket.code ? await ticketQr(ticket.code) : null,
    })),
  );
  const [care, [event, method], complaints, assistant] = tickets.length
    ? await Promise.all([
        new PostPurchaseService(new PostPurchaseRepository(db), viewer).booking(
          id,
        ),
        // The tickets are shown without these too.
        new ReservationService(new ReservationRepository(db), viewer)
          .get(id)
          .then(
            async ({ event_id, payment }) =>
              [await eventLook(event_id), payment?.method] as const,
          )
          .catch(() => [null, null] as const),
        unlessMissing(
          new AftercareService(
            new AftercareRepository(db),
            viewer,
          ).bookingComplaints(id),
        ),
        showsAssistant(db),
      ])
    : [null, [null, null] as const, null, false];
  return (
    <BookingTicketsView
      id={id}
      cards={cards}
      care={care}
      event={event}
      complaints={complaints}
      assistant={assistant}
      demo={demoPaymentsEnabled()}
      method={method}
    />
  );
}
