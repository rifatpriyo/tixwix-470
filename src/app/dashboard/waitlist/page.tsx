import { WaitlistView } from "@/components/screens/waitlist-view";
import { idSchema, pageSchema, pageSize } from "@/lib/checkout";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { PostPurchaseService } from "@/services/post-purchase";
import { protectedPage } from "@/services/context";

export const metadata = { title: "My waitlist" };

export default async function WaitlistPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; entry?: string }>;
}) {
  const { db, viewer } = await protectedPage("customer");
  const params = await searchParams;
  const page = pageSchema.catch(1).parse(params.page);
  const entry = idSchema.safeParse(params.entry).data;
  const service = new PostPurchaseService(
    new PostPurchaseRepository(db),
    viewer,
  );
  const entries = await service.waitlist(page, entry);
  return (
    <WaitlistView
      entries={entries.slice(0, pageSize)}
      single={!!entry}
      page={page}
      more={entries.length > pageSize}
    />
  );
}
