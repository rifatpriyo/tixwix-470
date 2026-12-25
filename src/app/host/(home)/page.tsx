import { z } from "zod";
import { HostView } from "@/components/screens/host-view";
import { eventStatuses } from "@/lib/events";
import { pageSchema } from "@/lib/checkout";
import { EventRepository } from "@/repositories/events";
import { protectedPage } from "@/services/context";
import { hostHome } from "@/services/host-home";

export const metadata = { title: "Host dashboard" };

export default async function HostDashboard({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { accounts, viewer, db } = await protectedPage("host");
  const params = await searchParams;
  const only = z.enum(eventStatuses).safeParse(params.status).data ?? null;
  const page = only ? pageSchema.catch(1).parse(params.page) : 1;
  const [groups, host] = await Promise.all([
    hostHome(new EventRepository(db), viewer.id, only, page),
    accounts.host(viewer.id),
  ]);
  return (
    <HostView
      groups={groups}
      host={host}
      only={only}
      page={page}
      // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
      now={Date.now()}
    />
  );
}
