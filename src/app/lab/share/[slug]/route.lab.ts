import { labEvent, labEvents } from "../../fixtures";
import { posterArt } from "../../poster-art";
import { shareImage } from "@/services/share-image";

/** The picture other sites show for a link to a lab event. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const event = labEvent((await params).slug);
  if (!event) return new Response(null, { status: 404 });
  const index = labEvents().findIndex(({ id }) => id === event.id);
  return shareImage(
    event,
    event.poster ? new Blob([posterArt(event.category, index)]) : null,
  );
}
