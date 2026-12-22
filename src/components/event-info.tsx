import { EventPoster } from "@/components/event-poster";
import {
  bdt,
  dhakaDate,
  textLang,
  type EventDetail,
  type EventReview,
} from "@/lib/events";
/** Everything about an event, for its host and reviewers. Visitors get
    screens/event-view.tsx. */
export function EventInfo({ event }: { event: EventDetail }) {
  return (
    <div
      data-category={event.category}
      className="grid items-start gap-8 md:grid-cols-[minmax(0,22rem)_1fr]"
    >
      <EventPoster
        event={event}
        fit="contain"
        alt={`${event.title || "Event"} poster`}
      />
      <div className="space-y-6">
        <p className="font-medium capitalize text-event">{event.category}</p>
        <h1 className="page-title" lang={textLang(event.title)}>
          {event.title || "Untitled draft"}
        </h1>
        <p>Organized by {event.organizer_name}</p>
        <p
          className="whitespace-pre-wrap break-words"
          lang={textLang(event.description)}
        >
          {event.description || "No description yet."}
        </p>
        <section>
          <h2 className="mb-1 text-xl">Venue</h2>
          <p>{event.venue?.name}</p>
          <p>
            {event.venue?.address}, {event.venue?.city}
          </p>
        </section>
        <section>
          <h2 className="mb-1 text-xl">Sessions · Asia/Dhaka</h2>
          {event.sessions.map((s) => (
            <p key={s.id}>
              {dhakaDate(s.starts_at)} – {dhakaDate(s.ends_at)}
              {s.canceled_at && " · Canceled"}
            </p>
          ))}
        </section>
        <section>
          <h2 className="mb-1 text-xl">Tickets</h2>
          {event.tickets.map((t) => (
            <p key={t.id}>
              {t.name || "Unnamed category"} · {bdt(t.price_minor)} · Capacity{" "}
              {t.capacity ?? "not set"}
            </p>
          ))}
        </section>
      </div>
    </div>
  );
}
export function EventHistory({ reviews }: { reviews: EventReview[] }) {
  return (
    <section className="panel mt-8">
      <h2 className="mb-4 text-xl">Review history</h2>
      <ol className="space-y-4">
        {reviews.map((r) => (
          <li key={r.id}>
            <p className="font-medium capitalize">
              {r.previous_status?.replaceAll("_", " ") ?? "Created"} →{" "}
              {r.new_status.replaceAll("_", " ")}
            </p>
            <p className="subtle">
              {dhakaDate(r.created_at)} · Actor:{" "}
              {r.actor_id ?? "Deleted account"}
            </p>
            {r.feedback && (
              <p className="mt-1 whitespace-pre-wrap break-words">
                {r.feedback}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
