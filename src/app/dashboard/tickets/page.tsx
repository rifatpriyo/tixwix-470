import { MyTicketsView } from "@/components/screens/my-tickets-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import {
  givenTickets,
  isGiven,
  splitBookings,
  stillOn,
  type MyBooking,
  type MyEntry,
} from "@/lib/my-tickets";
import { CheckoutRepository } from "@/repositories/checkout";
import { TransferRepository } from "@/repositories/transfers";
import { entryLook } from "@/services/account-home";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";
import { toReview } from "@/services/ratings";
import { TransferService } from "@/services/transfers";

export const metadata = { title: "My tickets" };

export default async function MyTickets({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const context = await protectedPage("customer");
  const { viewer, db } = context;
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const service = new CheckoutService(new CheckoutRepository(db), viewer);
  // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
  const now = Date.now();
  const [bookings, { offers, tickets }, reviews] = await Promise.all([
    service.allBookings(),
    new TransferService(new TransferRepository(db), viewer).allReceived(),
    page === 1 ? toReview(context) : null,
  ]);
  const { upcoming, past } = splitBookings<MyEntry>(
    [...bookings, ...givenTickets(tickets)],
    now,
  );
  const known = new Map(
    (
      await service.withTickets(
        upcoming.filter((entry): entry is MyBooking => !isGiven(entry)),
      )
    ).map((booking) => [booking.id, booking]),
  );
  const detailed = upcoming.map((entry) => known.get(entry.id) ?? entry);
  const next = detailed.find(stillOn);
  return (
    <MyTicketsView
      offers={offers}
      reviews={reviews}
      upcoming={detailed}
      past={past.slice((page - 1) * pageSize, page * pageSize)}
      look={next ? await entryLook(context, next) : null}
      now={now}
      page={page}
      pages={Math.ceil(past.length / pageSize)}
    />
  );
}
