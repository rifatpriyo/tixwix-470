import { answerInvitation } from "@/controllers/guests";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return answerInvitation(request, (await params).id);
}
