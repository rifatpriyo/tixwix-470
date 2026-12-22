/* eslint-disable @next/next/no-img-element -- The poster endpoint checks access and resizes. */
import { CalendarIcon } from "@radix-ui/react-icons";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import {
  bdt,
  dhakaDate,
  posterUrl,
  posterWidths,
  textLang,
  type EventDetail,
  type EventReview,
} from "@/lib/events";
export function EventPoster({ event }: { event: EventDetail }) {
  return event.poster ? (
    <img
      src={posterUrl(event, 640)}
      srcSet={posterWidths
        .map((width) => `${posterUrl(event, width)} ${width}w`)
        .join(", ")}
      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 560px"
      loading="lazy"
      decoding="async"
      alt={`${event.title || "Event"} poster`}
      className="aspect-[16/10] w-full rounded-lg bg-secondary object-cover"
    />
  ) : (
    <div
      data-category={event.category}
      className="flex aspect-[16/10] items-end rounded-xl bg-secondary p-5 text-event"
      style={{
        backgroundImage:
          "radial-gradient(90% 120% at 50% 0, color-mix(in srgb, var(--event-accent) 30%, transparent), transparent 70%)",
      }}
    >
      <span className="font-display text-xl font-bold capitalize">
        {event.category || "Event"}
      </span>
    </div>
  );
}
export function EventCards({ events }: { events: EventDetail[] }) {
  return events.length ? (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((e) => (
        <Link
          key={e.id}
          href={`/events/${e.slug}`}
          data-category={e.category}
          className="group flex flex-col gap-2 rounded-xl border bg-card p-3 pb-5 transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-event/60 hover:shadow-raised"
        >
          <EventPoster event={e} />
          <p className="mt-2 px-2 text-sm font-medium capitalize text-event">
            {e.category}
          </p>
          <h2 lang={textLang(e.title)} className="px-2 text-2xl">
            {e.title}
          </h2>
          <p className="px-2 text-sm">
            {dhakaDate(e.next_session)}{" "}
            <span className="text-muted-foreground">(Dhaka)</span>
          </p>
          <p className="px-2 text-sm text-muted-foreground">
            {e.venue?.name} · {e.venue?.city}
          </p>
          <p className="mt-auto px-2 pt-2 font-semibold tabular-nums">
            From {bdt(e.starting_price)}
          </p>
        </Link>
      ))}
    </div>
  ) : (
    <EmptyState
      icon={<CalendarIcon />}
      title="No events found"
      description="Try a different search or check back for newly published events."
    />
  );
}
export function EventInfo({ event }: { event: EventDetail }) {
  return (
    <div
      data-category={event.category}
      className="grid items-start gap-8 md:grid-cols-2"
    >
      <EventPoster event={event} />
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
