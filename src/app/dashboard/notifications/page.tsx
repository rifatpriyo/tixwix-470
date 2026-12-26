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
  const service = new PostPurchaseService(
    new PostPurchaseRepository(db),
    viewer,
  );
  const [notices, emails] = await Promise.all([
    service.inbox(page),
    service.sendsEmails(),
  ]);
  return (
    <InboxView
      notices={notices.slice(0, pageSize)}
      emails={emails}
      page={page}
      more={notices.length > pageSize}
    />
  );
}
