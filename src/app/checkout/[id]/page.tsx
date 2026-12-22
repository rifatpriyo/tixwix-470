import { notFound } from "next/navigation";
import { protectedPage } from "@/services/context";
import { CheckoutPanel } from "@/components/checkout-panel";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { ReservationRepository } from "@/repositories/reservations";
import { ReservationService } from "@/services/reservations";
import { demoPaymentsEnabled } from "@/services/demo-payments";
import { publicEvents } from "@/services/events";

export const metadata = { title: "Checkout" };
export default async function Checkout({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("customer");
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) notFound();
  const service = new ReservationService(new ReservationRepository(db), viewer);
  const booking = await service.get(parsed.data).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  // Only for the poster and the way back to the seats, so checkout goes on
  // without it.
  const event = await publicEvents()
    .find(booking.event_id)
    .catch(() => null);
  return (
    <div className="page">
      <CheckoutPanel
        booking={booking}
        demo={demoPaymentsEnabled()}
        event={
          event?.status === "published"
            ? {
                id: event.id,
                slug: event.slug,
                category: event.category,
                poster: event.poster,
                version: event.version,
              }
            : null
        }
      />
    </div>
  );
}
