import { payoutStatement } from "@/controllers/payouts";

export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return payoutStatement(request, (await params).id);
}
