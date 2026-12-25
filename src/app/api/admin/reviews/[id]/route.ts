import { decideReview } from "@/controllers/ratings";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return decideReview(request, (await params).id);
}
