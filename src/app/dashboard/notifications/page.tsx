import { InboxView } from "@/components/screens/inbox-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { PostPurchaseService } from "@/services/post-purchase";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage();
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const notices = await new PostPurchaseService(
    new PostPurchaseRepository(db),
    viewer,
  ).inbox(page);
  return (
    <InboxView
      notices={notices.slice(0, pageSize)}
      page={page}
      more={notices.length > pageSize}
    />
  );
}
