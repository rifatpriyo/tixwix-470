import {
  dhakaDate,
  textLang,
  type EventReview,
  type EventStatus,
} from "@/lib/events";

const happened: Record<EventStatus, string> = {
  draft: "Back to draft after an edit",
  pending_review: "Submitted for review",
  changes_requested: "Changes requested",
  published: "Approved and published",
};

/** What happened to an event, latest first. */
export function EventHistory({
  reviews,
  hostId,
}: {
  reviews: EventReview[];
  hostId: string;
}) {
  return (
    <section aria-labelledby="history">
      <h2 id="history" className="mb-3 text-2xl">
        Review history
      </h2>
      {reviews.length ? (
        <ol className="divide-y border-y text-sm">
          {reviews.map((review) => (
            <li key={review.id} className="space-y-1 py-3">
              <p className="font-medium">
                {review.previous_status
                  ? happened[review.new_status]
                  : "Draft created"}
              </p>
              <p className="text-muted-foreground tabular-nums">
                {dhakaDate(review.created_at)} by{" "}
                {review.actor_id === null
                  ? "a deleted account"
                  : review.actor_id === hostId
                    ? "the host"
                    : "an administrator"}
              </p>
              {review.feedback && (
                <p
                  lang={textLang(review.feedback)}
                  className="whitespace-pre-wrap break-words"
                >
                  {review.feedback}
                </p>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="subtle">Nothing has happened yet.</p>
      )}
    </section>
  );
}
