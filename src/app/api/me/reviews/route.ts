import { myVisits, saveReview } from "@/controllers/ratings";
export const runtime = "nodejs";
export const GET = (request: Request) => myVisits(request);
export const POST = (request: Request) => saveReview(request);
