import { labEvents } from "../../fixtures";
import { posterArt } from "../../poster-art";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const index = labEvents().findIndex((event) => event.id === id);
  if (index < 0) return new Response(null, { status: 404 });
  return new Response(posterArt(labEvents()[index].category, index), {
    headers: { "Content-Type": "image/svg+xml" },
  });
}
