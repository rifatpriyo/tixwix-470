import { decideSettlement } from "@/controllers/payouts";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return decideSettlement(request, (await params).id);
}
