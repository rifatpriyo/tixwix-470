import { RefundReviewView } from "@/components/screens/refund-review-view";
import { pageSchema } from "@/lib/checkout";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { protectedPage } from "@/services/context";
import { PostPurchaseService } from "@/services/post-purchase";

export const metadata = { title: "Refunds and notifications" };

export default async function PostPurchaseReview({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const review = await new PostPurchaseService(
    new PostPurchaseRepository(db),
    viewer,
  ).review(page);
  return <RefundReviewView review={review} page={page} />;
}
