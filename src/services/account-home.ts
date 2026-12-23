import "server-only";
import type { AccountHome } from "@/lib/account-home";
import {
  givenTickets,
  isGiven,
  splitBookings,
  stillOn,
  type MyEntry,
} from "@/lib/my-tickets";
import type { ReceivedTickets } from "@/lib/transfers";
import { CheckoutRepository } from "@/repositories/checkout";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { ReservationRepository } from "@/repositories/reservations";
import { TransferRepository } from "@/repositories/transfers";
import { CheckoutService } from "@/services/checkout";
import type { protectedPage } from "@/services/context";
import { bookingLook, eventLook } from "@/services/event-look";
import { PostPurchaseService } from "@/services/post-purchase";
import { ReservationService } from "@/services/reservations";
import { TransferService } from "@/services/transfers";

type Context = Awaited<ReturnType<typeof protectedPage>>;

/** The poster and address of what somebody bought or was given. */
export async function entryLook({ db, viewer }: Context, entry: MyEntry) {
  if (isGiven(entry)) return entry.event_id ? eventLook(entry.event_id) : null;
  return bookingLook(
    new ReservationService(new ReservationRepository(db), viewer),
    entry.id,
  );
}

/** The first event still to come that has not been called off, and for which
    this person still has a ticket. */
async function nextEvent(
  context: Context,
  received: Promise<ReceivedTickets>,
  now: number,
) {
  const service = new CheckoutService(
    new CheckoutRepository(context.db),
    context.viewer,
  );
  const [bookings, { tickets }] = await Promise.all([
    service.allBookings(),
    received,
  ]);
  const { upcoming } = splitBookings<MyEntry>(
    [...bookings, ...givenTickets(tickets)],
    now,
  );
  let asked = 0;
  for (const entry of upcoming) {
    // Each booking costs a request, so not more than a few.
    if (!isGiven(entry) && ++asked > 6) break;
    const detailed = isGiven(entry)
      ? entry
      : (await service.withTickets([entry]))[0];
    if (stillOn(detailed))
      return { booking: detailed, look: await entryLook(context, detailed) };
  }
  return null;
}

/** What needs someone's attention. Each part may fail without the others. */
export async function accountHome(
  context: Context,
  now: number,
): Promise<AccountHome> {
  const customer = context.viewer.roles.includes("customer");
  const service = new PostPurchaseService(
    new PostPurchaseRepository(context.db),
    context.viewer,
  );
  const missing = () => undefined;
  const received = customer
    ? new TransferService(
        new TransferRepository(context.db),
        context.viewer,
      ).allReceived()
    : Promise.resolve({ offers: [], tickets: [] });
  const [next, offers, ticketOffers, unread] = await Promise.all([
    customer ? nextEvent(context, received, now).catch(missing) : null,
    customer
      ? service
          .waitlist(1)
          .then((entries) =>
            entries.filter(
              ({ state, deadline }) =>
                state === "offered" &&
                (!deadline || Date.parse(deadline) > now),
            ),
          )
          .catch(missing)
      : [],
    received.then((found) => found.offers).catch(missing),
    service
      .inbox(1)
      .then((notices) => notices.filter(({ read_at }) => !read_at))
      .catch(missing),
  ]);
  return { next, offers, ticketOffers, unread };
}
