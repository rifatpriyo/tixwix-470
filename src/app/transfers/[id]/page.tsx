import { notFound, redirect } from "next/navigation";
import { OfferSignedOut } from "@/components/screens/offer-closed-view";
import { OfferView } from "@/components/screens/offer-view";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { TransferRepository } from "@/repositories/transfers";
import { pageContext } from "@/services/context";
import { eventLook } from "@/services/event-look";
import { TransferService } from "@/services/transfers";

// The same for every link, because nobody has signed in yet when it is shared.
export const metadata = {
  title: "Ticket offer",
  description: "Sign in to see whether a ticket is waiting for you.",
  robots: { index: false },
};

export default async function OfferPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const context = await pageContext();
  if (!context) return <OfferSignedOut back={`/transfers/${id}`} />;
  const { db, viewer } = context;
  if (!viewer.roles.includes("customer")) redirect("/dashboard?notice=access");
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();
  const transfer = await new TransferService(new TransferRepository(db), viewer)
    .find(parsed.data)
    .catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) notFound();
      throw error;
    });
  return (
    <OfferView transfer={transfer} event={await eventLook(transfer.event_id)} />
  );
}
