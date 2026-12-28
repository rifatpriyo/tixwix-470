import { notFound } from "next/navigation";
import { ReceiptView } from "@/components/screens/receipt-view";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { ReservationRepository } from "@/repositories/reservations";
import { protectedPage } from "@/services/context";
import { PostPurchaseService } from "@/services/post-purchase";
import { ReservationService } from "@/services/reservations";

export const metadata = { title: "Receipt" };

/** For the buyer only: the database gives the booking to nobody else, also not
    to somebody who was given a ticket of it. */
export default async function Receipt({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("customer");
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) notFound();
  const missing = (error: unknown) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  };
  const booking = await new ReservationService(
    new ReservationRepository(db),
    viewer,
  )
    .get(parsed.data)
    .catch(missing);
  // Nothing was paid yet, or for good.
  if (booking.state !== "confirmed" || !booking.payment) notFound();
  const { refunds } = await new PostPurchaseService(
    new PostPurchaseRepository(db),
    viewer,
  ).booking(parsed.data);
  return (
    <ReceiptView
      booking={booking}
      payment={booking.payment}
      refunds={refunds}
    />
  );
}
