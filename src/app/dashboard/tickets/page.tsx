import { MyTicketsView } from "@/components/screens/my-tickets-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { calledOff, splitBookings } from "@/lib/my-tickets";
import { CheckoutRepository } from "@/repositories/checkout";
import { ReservationRepository } from "@/repositories/reservations";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";
import { bookingLook } from "@/services/event-look";
import { ReservationService } from "@/services/reservations";

export const metadata = { title: "My tickets" };

export default async function MyTickets({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { viewer, db } = await protectedPage("customer");
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const service = new CheckoutService(new CheckoutRepository(db), viewer);
  // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
  const now = Date.now();
  const { upcoming, past } = splitBookings(await service.allBookings(), now);
  const detailed = await service.withTickets(upcoming);
  const next = detailed.find((booking) => !calledOff(booking));
  return (
    <MyTicketsView
      upcoming={detailed}
      past={past.slice((page - 1) * pageSize, page * pageSize)}
      look={
        next
          ? await bookingLook(
              new ReservationService(new ReservationRepository(db), viewer),
              next.id,
            )
          : null
      }
      now={now}
      page={page}
      pages={Math.ceil(past.length / pageSize)}
    />
  );
}
