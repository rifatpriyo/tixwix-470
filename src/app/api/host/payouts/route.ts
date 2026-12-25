import { requestPayout } from "@/controllers/payouts";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return requestPayout(request);
}
