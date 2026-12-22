/* eslint-disable @next/next/no-img-element -- The poster endpoint checks access and resizes. */
import { ViewTransition } from "react";
import { posterUrl, posterWidths, type EventDetail } from "@/lib/events";
import { cn } from "@/lib/utils";

type Poster = Pick<EventDetail, "id" | "version" | "poster" | "category">;
export const posterSrcSet = (event: Poster) =>
  posterWidths
    .map((width) => `${posterUrl(event, width)} ${width}w`)
    .join(", ");

/** What stands in for a poster: an empty stage in the category's colour. */
export function PosterFallback({
  category,
  className,
}: {
  category: string;
  className?: string;
}) {
  return (
    <span
      data-theme="dark"
      data-category={category}
      className={cn(
        "@container flex size-full items-end bg-secondary p-[8%] text-event",
        className,
      )}
      style={{
        backgroundImage:
          "radial-gradient(75% 16% at 50% 84%, color-mix(in srgb, var(--event-accent) 45%, transparent), transparent), conic-gradient(from 158deg at 50% -8%, transparent, color-mix(in srgb, var(--event-accent) 30%, transparent) 22deg, transparent 44deg)",
      }}
    >
      {category && category !== "other" && (
        // A thumbnail has no room for the word.
        <span className="hidden font-display text-xl font-bold capitalize @[5rem]:inline">
          {category}
        </span>
      )}
    </span>
  );
}

/** A 4:5 poster. `morph` lets it travel to the event page; only one poster of
    an event on a page may have it. */
export function EventPoster({
  event,
  sizes = "(max-width: 640px) 100vw, 480px",
  priority = false,
  morph = false,
  fit = "cover",
  alt = "",
  src,
  className,
}: {
  event: Poster;
  sizes?: string;
  priority?: boolean;
  morph?: boolean;
  /** "contain" shows the whole poster, whatever its shape. */
  fit?: "cover" | "contain";
  alt?: string;
  /** A picture that the site does not have yet, as the editor shows it. */
  src?: string | null;
  className?: string;
}) {
  const picture = (
    <span
      className={cn(
        "relative block aspect-4/5 overflow-hidden rounded-xl bg-secondary",
        className,
      )}
    >
      {src ? (
        <img src={src} alt={alt} className="relative size-full object-cover" />
      ) : event.poster ? (
        <>
          {fit === "contain" && (
            <img
              src={posterUrl(event, 320)}
              alt=""
              className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-xl"
            />
          )}
          <img
            data-poster
            src={posterUrl(event, 640)}
            srcSet={posterSrcSet(event)}
            sizes={sizes}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            decoding="async"
            className={cn(
              "relative size-full",
              fit === "contain" ? "object-contain" : "object-cover",
            )}
          />
        </>
      ) : (
        <PosterFallback category={event.category} />
      )}
    </span>
  );
  return morph ? (
    <ViewTransition
      name={`poster-${event.id}`}
      share="poster-move"
      default="none"
    >
      {picture}
    </ViewTransition>
  ) : (
    picture
  );
}
