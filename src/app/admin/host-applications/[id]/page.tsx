import { notFound } from "next/navigation";
import { AdminApplicationView } from "@/components/screens/admin-application-view";
import { AppError } from "@/lib/errors";
import { uuidSchema } from "@/lib/validation";
import { ApplicationRepository } from "@/repositories/applications";
import { ApplicationService } from "@/services/applications";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Review application" };

export default async function AdminDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const { data: id } = uuidSchema.safeParse((await params).id);
  if (!id) notFound();
  const service = new ApplicationService(new ApplicationRepository(db), viewer);
  const [detail, queue] = await Promise.all([
    service.detail(id).catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) notFound();
      throw error;
    }),
    service.list("pending", 1, true),
  ]);
  return (
    <AdminApplicationView
      {...detail}
      queue={queue.applications}
      total={queue.total}
    />
  );
}
