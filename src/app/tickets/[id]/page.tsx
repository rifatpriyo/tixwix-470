import { notFound, redirect } from "next/navigation";
import { GivenTicketsView } from "@/components/screens/given-tickets-view";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { ticketQr } from "@/lib/ticket-document";
import { byLabel } from "@/lib/utils";
import { CheckoutRepository } from "@/repositories/checkout";
import { TransferRepository } from "@/repositories/transfers";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";
import { eventLook } from "@/services/event-look";
import { TransferService } from "@/services/transfers";

export const metadata = { title: "My tickets for an event" };

/** Every ticket this person was given for the session of this one. What they
    bought is with its booking. */
export default async function GivenTickets({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, viewer } = await protectedPage("customer", `/tickets/${id}`);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();
  const ticket = await new CheckoutService(new CheckoutRepository(db), viewer)
    .ticket(parsed.data)
    .catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) notFound();
      throw error;
    });
  if (ticket.booking_id) redirect(`/checkout/${ticket.booking_id}/tickets`);
  const [received, event] = await Promise.all([
    new TransferService(new TransferRepository(db), viewer).allReceived(),
    ticket.event_id ? eventLook(ticket.event_id) : null,
  ]);
  const others = received.tickets.filter(
    ({ id, session_id }) =>
      session_id === ticket.session_id && id !== ticket.id,
  );
  const cards = await Promise.all(
    byLabel([ticket, ...others]).map(async (one) => ({
      ticket: one,
      qr: one.code ? await ticketQr(one.code) : null,
    })),
  );
  return <GivenTicketsView cards={cards} event={event} />;
}
