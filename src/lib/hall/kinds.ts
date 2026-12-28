/** The rooms an event can have. Apart from the layout, so that a page that only
    asks for the kind of a room downloads no shapes. */
export type RoomKind =
  "concert" | "cinema" | "comedy" | "sports" | "auditorium";
export const roomKinds: [RoomKind, ...RoomKind[]] = [
  "concert",
  "cinema",
  "comedy",
  "sports",
  "auditorium",
];

export function roomFor(category: string): RoomKind {
  if (category === "concert" || category === "comedy" || category === "sports")
    return category;
  return category === "movie" ? "cinema" : "auditorium";
}

/** The room of an inventory answer, or null when nothing can be drawn. Before
    halls had sections, every mapped event answered "concert-hall-v1". */
export function roomOf(
  preview: string | null,
  category: string,
): RoomKind | null {
  if (preview === "concert-hall-v1") return roomFor(category);
  return roomKinds.find((kind) => kind === preview) ?? null;
}
