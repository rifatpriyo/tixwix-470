import { continueComplaint } from "@/controllers/aftercare";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return continueComplaint(request, (await params).id);
}
