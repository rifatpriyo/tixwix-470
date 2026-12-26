import { AftercareNotReady } from "@/components/screens/aftercare-not-ready";
import { HostComplaintsView } from "@/components/screens/complaints-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { AftercareRepository } from "@/repositories/aftercare";
import { AftercareService, unlessMissing } from "@/services/aftercare";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Complaints" };

export default async function HostComplaints({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage("host");
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const complaints = await unlessMissing(
    new AftercareService(new AftercareRepository(db), viewer).hostComplaints(
      page,
    ),
  );
  if (!complaints)
    return (
      <AftercareNotReady
        title="Complaints"
        what="Complaints"
        back={{ href: "/host", label: "Back to your events" }}
      />
    );
  return (
    <HostComplaintsView
      complaints={complaints.slice(0, pageSize)}
      page={page}
      more={complaints.length > pageSize}
    />
  );
}
