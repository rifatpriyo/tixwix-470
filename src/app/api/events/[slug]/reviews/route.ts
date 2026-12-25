import { eventReviews } from "@/controllers/ratings";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return eventReviews(request, (await params).slug);
}
