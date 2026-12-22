import "server-only";
import type { AccountHome } from "@/lib/account-home";
import { calledOff, splitBookings } from "@/lib/my-tickets";
import { CheckoutRepository } from "@/repositories/checkout";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { ReservationRepository } from "@/repositories/reservations";
import { CheckoutService } from "@/services/checkout";
import type { protectedPage } from "@/services/context";
import { bookingLook } from "@/services/event-look";
import { PostPurchaseService } from "@/services/post-purchase";
import { ReservationService } from "@/services/reservations";

type Context = Awaited<ReturnType<typeof protectedPage>>;

/** The first booking still to come that has not been called off. */
async function nextBooking({ db, viewer }: Context, now: number) {
  const service = new CheckoutService(new CheckoutRepository(db), viewer);
  const { upcoming } = splitBookings(await service.allBookings(), now);
  for (const booking of upcoming.slice(0, 6)) {
    const [detailed] = await service.withTickets([booking]);
    if (!calledOff(detailed))
      return {
        booking: detailed,
        look: await bookingLook(
          new ReservationService(new ReservationRepository(db), viewer),
          booking.id,
        ),
      };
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
  const [next, offers, unread] = await Promise.all([
    customer ? nextBooking(context, now).catch(missing) : null,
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
    service
      .inbox(1)
      .then((notices) => notices.filter(({ read_at }) => !read_at))
      .catch(missing),
  ]);
  return { next, offers, unread };
}
