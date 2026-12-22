import { notFound } from "next/navigation";
import { AdminEventView } from "@/components/screens/admin-event-view";
import { idSchema } from "@/lib/checkout";
import { EventRepository } from "@/repositories/events";
import { ReservationRepository } from "@/repositories/reservations";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Review event" };

export default async function ReviewEvent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db } = await protectedPage("admin");
  const { data: id } = idSchema.safeParse((await params).id);
  if (!id) notFound();
  const repository = new EventRepository(db);
  const [event, numbered, hall, reviews, queue] = await Promise.all([
    repository.find(id),
    repository.numberedCategory(id),
    new ReservationRepository(db).layout(id),
    repository.history(id),
    repository.list(null, "pending_review", 1, true),
  ]);
  if (!event) notFound();
  return (
    <AdminEventView
      event={event}
      numbered={numbered}
      hall={hall}
      reviews={reviews}
      queue={queue.events}
      total={queue.total}
      // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
      now={Date.now()}
    />
  );
}
