import { publicDetail } from "@/controllers/events";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return publicDetail(request, (await params).slug);
}
