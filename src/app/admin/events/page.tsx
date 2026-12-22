import { z } from "zod";
import { AdminEventsView } from "@/components/screens/admin-events-view";
import { pageSchema } from "@/lib/checkout";
import { eventStatuses } from "@/lib/events";
import { EventRepository } from "@/repositories/events";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Review events" };

export default async function EventQueue({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { db } = await protectedPage("admin");
  const params = await searchParams;
  const status = z
    .enum([...eventStatuses, "all"])
    .catch("pending_review")
    .parse(params.status);
  const page = pageSchema.catch(1).parse(params.page);
  const { events, total } = await new EventRepository(db).list(
    null,
    status,
    page,
    status === "pending_review",
  );
  return (
    <AdminEventsView
      events={events}
      total={total}
      status={status}
      page={page}
    />
  );
}
