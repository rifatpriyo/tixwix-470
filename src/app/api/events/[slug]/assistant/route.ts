import { askAssistant } from "@/controllers/assistant";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return askAssistant(request, (await params).slug);
}
