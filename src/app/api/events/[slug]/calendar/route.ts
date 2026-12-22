import { eventCalendar } from "@/controllers/events";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return eventCalendar(request, (await params).slug);
}
