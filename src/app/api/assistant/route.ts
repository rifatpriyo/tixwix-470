import { askAssistant } from "@/controllers/assistant";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return askAssistant(request);
}
