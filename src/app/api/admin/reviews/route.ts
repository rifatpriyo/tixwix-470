import { reportedReviews } from "@/controllers/ratings";
export const runtime = "nodejs";
export const GET = (request: Request) => reportedReviews(request);
