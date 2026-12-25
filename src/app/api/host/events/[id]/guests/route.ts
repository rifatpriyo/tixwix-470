import { eventGuests, inviteGuest } from "@/controllers/guests";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  return eventGuests(request, (await params).id);
}
export async function POST(request: Request, { params }: Context) {
  return inviteGuest(request, (await params).id);
}
