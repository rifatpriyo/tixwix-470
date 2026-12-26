import { saveKnowledge } from "@/controllers/assistant";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return saveKnowledge(request, (await params).id);
}
