import { MyReviewsView } from "@/components/screens/my-reviews-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { RatingRepository } from "@/repositories/ratings";
import { protectedPage } from "@/services/context";
import { RatingService } from "@/services/ratings";

export const metadata = { title: "My reviews" };

export default async function MyReviews({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer, accounts } = await protectedPage(
    "customer",
    "/dashboard/reviews",
  );
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const [visits, profile] = await Promise.all([
    new RatingService(new RatingRepository(db), viewer).visits(page),
    accounts.profile(viewer.id),
  ]);
  return (
    <MyReviewsView
      visits={visits && visits.slice(0, pageSize)}
      name={profile.display_name}
      page={page}
      more={!!visits && visits.length > pageSize}
    />
  );
}
