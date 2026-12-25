import { hostEarnings } from "@/controllers/payouts";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return hostEarnings(request);
}
