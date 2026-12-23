import { offerTicket } from "@/controllers/transfers";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return offerTicket(request, (await params).id);
}
