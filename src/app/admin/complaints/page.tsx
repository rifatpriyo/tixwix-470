import { AftercareNotReady } from "@/components/screens/aftercare-not-ready";
import { AdminComplaintsView } from "@/components/screens/complaints-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { complaintListSchema } from "@/lib/complaint-schemas";
import { AftercareRepository } from "@/repositories/aftercare";
import { AftercareService, unlessMissing } from "@/services/aftercare";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Complaint cases" };

export default async function ComplaintCases({
  searchParams,
}: {
  searchParams: Promise<{ list?: string; page?: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const params = await searchParams;
  const list = complaintListSchema.catch("waiting").parse(params.list);
  const page = pageSchema.catch(1).parse(params.page);
  const complaints = await unlessMissing(
    new AftercareService(new AftercareRepository(db), viewer).complaintQueue(
      list,
      page,
    ),
  );
  if (!complaints)
    return (
      <AftercareNotReady
        title="Complaint cases"
        what="Complaints"
        back={{ href: "/admin/events", label: "Review events" }}
      />
    );
  return (
    <AdminComplaintsView
      complaints={complaints.slice(0, pageSize)}
      list={list}
      page={page}
      more={complaints.length > pageSize}
    />
  );
}
