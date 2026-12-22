import { redirect } from "next/navigation";
import { CheckInView } from "@/components/screens/check-in-view";
import { CheckoutRepository } from "@/repositories/checkout";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Ticket check-in" };

export default async function CheckIn({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const { db, viewer } = await protectedPage();
  if (!viewer.roles.includes("host") && !viewer.roles.includes("admin"))
    redirect("/dashboard?notice=access");
  const service = new CheckoutService(new CheckoutRepository(db), viewer);
  const [events, params] = await Promise.all([
    service.admissionEvents(),
    searchParams,
  ]);
  return (
    <CheckInView
      events={events}
      asked={params.event}
      // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
      now={Date.now()}
      host={viewer.roles.includes("host")}
    />
  );
}
