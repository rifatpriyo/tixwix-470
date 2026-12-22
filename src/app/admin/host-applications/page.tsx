import { AdminApplicationsView } from "@/components/screens/admin-applications-view";
import { filterSchema, pageSchema } from "@/lib/validation";
import { ApplicationRepository } from "@/repositories/applications";
import { ApplicationService } from "@/services/applications";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Review host applications" };

export default async function AdminApplications({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const params = await searchParams;
  const status = filterSchema.catch("pending").parse(params.status);
  const page = pageSchema.catch(1).parse(params.page ?? 1);
  const { applications, total } = await new ApplicationService(
    new ApplicationRepository(db),
    viewer,
  ).list(status, page, status === "pending");
  return (
    <AdminApplicationsView
      applications={applications}
      total={total}
      status={status}
      page={page}
    />
  );
}
