import { withdrawInvitation } from "@/controllers/guests";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withdrawInvitation(request, (await params).id);
}
