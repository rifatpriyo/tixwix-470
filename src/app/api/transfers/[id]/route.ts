import { answerTransfer, getTransfer } from "@/controllers/transfers";
export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Params) {
  return getTransfer(request, (await params).id);
}
export async function POST(request: Request, { params }: Params) {
  return answerTransfer(request, (await params).id);
}
