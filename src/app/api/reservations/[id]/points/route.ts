import { checkoutPoints } from "@/controllers/aftercare";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return checkoutPoints(request, (await params).id);
}
