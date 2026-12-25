import { settlements } from "@/controllers/payouts";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return settlements(request);
}
