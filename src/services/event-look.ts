import "server-only";
import type { EventLook } from "@/lib/events";
import { publicEvents } from "@/services/events";
import type { ReservationService } from "@/services/reservations";

/** The poster, colour and address of a public event. Null when the event is no
    longer public or cannot be read: checkout and tickets work without it. */
export async function eventLook(id: string): Promise<EventLook | null> {
  const event = await publicEvents()
    .find(id)
    .catch(() => null);
  return event?.status === "published"
    ? {
        id: event.id,
        slug: event.slug,
        category: event.category,
        poster: event.poster,
        version: event.version,
      }
    : null;
}
/** The same for one of the customer's own bookings. */
export const bookingLook = (service: ReservationService, booking: string) =>
  service
    .get(booking)
    .then(({ event_id }) => eventLook(event_id))
    .catch(() => null);
