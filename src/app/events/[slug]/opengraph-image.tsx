import { supabaseConfigured } from "@/lib/config";
import { publicEvents } from "@/services/events";
import { shareImage, shareSize } from "@/services/share-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Event poster, date and starting price";
export const size = shareSize;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const missing = new Response(null, { status: 404 });
  if (!supabaseConfigured()) return missing;
  // Always asks as a visitor, so a draft has no picture even for its host.
  const events = publicEvents();
  const event = await events.find((await params).slug, true);
  if (!event) return missing;
  return shareImage(
    event,
    event.poster ? await events.posterFile(event.poster) : null,
  );
}
