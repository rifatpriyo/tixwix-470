import { labEvents, labWhitePoster } from "../../fixtures";
import { posterArt } from "../../poster-art";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const index = labEvents().findIndex((event) => event.id === id);
  if (id === labWhitePoster)
    return new Response(
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#fff"/></svg>',
      { headers: { "Content-Type": "image/svg+xml" } },
    );
  if (index < 0) return new Response(null, { status: 404 });
  return new Response(posterArt(labEvents()[index].category, index), {
    headers: { "Content-Type": "image/svg+xml" },
  });
}
