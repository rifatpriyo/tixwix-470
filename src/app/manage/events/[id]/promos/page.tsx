import { notFound, redirect } from "next/navigation";
import { EventFrame } from "@/components/event-frame";
import { PromoManager } from "@/components/promo-manager";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { CheckoutRepository } from "@/repositories/checkout";
import { EventRepository } from "@/repositories/events";
import { showsAssistant } from "@/services/assistant";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Promo campaigns" };

export default async function EventPromos({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage();
  const admin = viewer.roles.includes("admin");
  if (!admin && !viewer.roles.includes("host"))
    redirect("/dashboard?notice=access");
  const { data: id } = idSchema.safeParse((await params).id);
  if (!id) notFound();
  const [campaigns, event] = await Promise.all([
    new CheckoutService(new CheckoutRepository(db), viewer)
      .campaigns(id)
      .catch((error: unknown) => {
        if (error instanceof AppError && [403, 404].includes(error.status))
          notFound();
        throw error;
      }),
    new EventRepository(db).find(id),
  ]);
  if (!event) notFound();
  const prices = event.tickets.map(({ price_minor }) => price_minor ?? 0);
  return (
    <EventFrame
      event={event}
      current="promos"
      admin={admin && event.host_id !== viewer.id}
      assistant={await showsAssistant(db)}
    >
      <PromoManager
        eventId={id}
        campaigns={campaigns}
        price={Math.max(0, ...prices) || null}
        // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
        now={Date.now()}
      />
    </EventFrame>
  );
}
