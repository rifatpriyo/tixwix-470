import { deleteKnowledge } from "@/controllers/assistant";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; entry: string }> },
) {
  const { id, entry } = await params;
  return deleteKnowledge(request, id, entry);
}
