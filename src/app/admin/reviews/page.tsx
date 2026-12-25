import { AdminReviewsView } from "@/components/screens/admin-reviews-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { caseListSchema } from "@/lib/rating-schemas";
import { RatingRepository } from "@/repositories/ratings";
import { protectedPage } from "@/services/context";
import { RatingService } from "@/services/ratings";

export const metadata = { title: "Reported reviews" };

export default async function ReportedReviews({
  searchParams,
}: {
  searchParams: Promise<{ list?: string; page?: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const params = await searchParams;
  const list = caseListSchema.catch("waiting").parse(params.list);
  const page = pageSchema.catch(1).parse(params.page);
  const cases = await new RatingService(new RatingRepository(db), viewer).cases(
    list,
    page,
  );
  return (
    <AdminReviewsView
      cases={cases && cases.slice(0, pageSize)}
      list={list}
      page={page}
      more={!!cases && cases.length > pageSize}
    />
  );
}
