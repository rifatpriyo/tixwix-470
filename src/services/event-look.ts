import "server-only";
import type { EventLook } from "@/lib/events";
import { EventRepository } from "@/repositories/events";
import { pageContext } from "@/services/context";
import { publicEvents } from "@/services/events";
import type { ReservationService } from "@/services/reservations";

/** The poster, colour and address of an event that this visitor can open. Null
    when it is not published now or cannot be read: checkout and tickets work
    without it. */
export async function eventLook(id: string): Promise<EventLook | null> {
  const read = async () => {
    const event = await publicEvents().find(id);
    if (event) return event;
    // A private one opens for its guests with their own sign-in.
    const context = await pageContext();
    return context && new EventRepository(context.db).find(id);
  };
  const event = await read().catch(() => null);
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
