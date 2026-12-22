import { assignSeating, seatingLayout } from "@/controllers/reservations";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return seatingLayout(request, (await params).id);
}
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return assignSeating(request, (await params).id);
}
