import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { idSchema, pageSchema, pageSize } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import {
  caseListSchema,
  decisionSchema,
  ratingSchema,
  reportRatingSchema,
} from "@/lib/rating-schemas";
import { reviewsOnPage } from "@/lib/ratings";
import { RatingRepository } from "@/repositories/ratings";
import { requestContext } from "@/services/context";
import { publicRatingsOf, RatingService } from "@/services/ratings";

async function workflow(request: Request) {
  const context = await requestContext(request);
  if (!context)
    throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
  return new RatingService(new RatingRepository(context.db), context.viewer);
}
function queryOf(request: Request) {
  const query = new URL(request.url).searchParams;
  return {
    page: pageSchema.parse(query.get("page") ?? undefined),
    list: query.get("list") ?? undefined,
  };
}

export function eventReviews(request: Request, slug: string) {
  return endpoint(async () => {
    const { page } = queryOf(request);
    const ratings = await publicRatingsOf(slug, page, () =>
      requestContext(request),
    );
    if (!ratings) throw new AppError(404, "Event unavailable.", "NOT_FOUND");
    return json({
      ratings: { ...ratings, reviews: ratings.reviews.slice(0, reviewsOnPage) },
      page,
      has_more: ratings.reviews.length > reviewsOnPage,
    });
  });
}

export function myVisits(request: Request) {
  return endpoint(async () => {
    const service = await workflow(request);
    const { page } = queryOf(request);
    const visits = (await service.visits(page)) ?? [];
    return json({
      visits: visits.slice(0, pageSize),
      page,
      has_more: visits.length > pageSize,
    });
  });
}

export function saveReview(request: Request) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    return json({
      review: await service.save(ratingSchema.parse(await body(request))),
    });
  });
}

export function reportReview(request: Request, id: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const input = reportRatingSchema.parse(await body(request));
    return json(await service.report(idSchema.parse(id), input));
  });
}

export function reportedReviews(request: Request) {
  return endpoint(async () => {
    const service = await workflow(request);
    const { page, list } = queryOf(request);
    const cases = (await service.cases(caseListSchema.parse(list), page)) ?? [];
    return json({
      cases: cases.slice(0, pageSize),
      page,
      has_more: cases.length > pageSize,
    });
  });
}

export function decideReview(request: Request, id: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const input = decisionSchema.parse(await body(request));
    return json({ case: await service.decide(idSchema.parse(id), input) });
  });
}
