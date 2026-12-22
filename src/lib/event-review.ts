import type { EventDetail, EventStatus } from "@/lib/events";

/** The administrator's words for each status, and the order of the filters. */
export const reviewFilters: { status: EventStatus | "all"; label: string }[] = [
  { status: "pending_review", label: "To review" },
  { status: "changes_requested", label: "Sent back" },
  { status: "published", label: "Live" },
  { status: "draft", label: "Drafts" },
  { status: "all", label: "All" },
];

const hour = 3_600_000;
/** Things a reviewer may want to look at. They never decide anything. */
export function reviewNotes(
  event: Pick<EventDetail, "sessions" | "poster" | "description">,
  now: number,
) {
  const starts = event.sessions.flatMap(
    ({ starts_at, ends_at, canceled_at }) =>
      starts_at && !canceled_at
        ? [[Date.parse(starts_at), Date.parse(ends_at ?? starts_at)]]
        : [],
  );
  const first = Math.min(...starts.map(([start]) => start));
  return [
    starts.some(([start]) => start <= now)
      ? "A session has started already."
      : first - now < 48 * hour && "The first session starts within two days.",
    starts.some(([start, end]) => end - start > 12 * hour) &&
      "A session lasts longer than twelve hours.",
    !event.poster && "There is no poster.",
    event.description.trim().length < 40 && "The description is very short.",
  ].filter((note) => note !== false);
}
