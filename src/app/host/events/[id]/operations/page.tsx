import { notFound } from "next/navigation";
import { EventFrame } from "@/components/event-frame";
import { EventOperations } from "@/components/event-operations";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { EventRepository } from "@/repositories/events";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { showsAssistant } from "@/services/assistant";
import { protectedPage } from "@/services/context";
import { PostPurchaseService } from "@/services/post-purchase";

export const metadata = { title: "Schedule and refund policy" };

export default async function EventOperationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("host");
  const { data: id } = idSchema.safeParse((await params).id);
  if (!id) notFound();
  const [operations, event] = await Promise.all([
    new PostPurchaseService(new PostPurchaseRepository(db), viewer)
      .operations(id)
      .catch((error: unknown) => {
        if (error instanceof AppError && error.status === 404) notFound();
        throw error;
      }),
    new EventRepository(db).find(id),
  ]);
  if (!event) notFound();
  return (
    <EventFrame
      event={event}
      current="operations"
      assistant={await showsAssistant(db)}
    >
      <EventOperations id={id} operations={operations} />
    </EventFrame>
  );
}
