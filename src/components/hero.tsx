"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { EventPoster, posterSrcSet } from "@/components/event-poster";
import { LinkPending } from "@/components/link-pending";
import { accentStyle, readAccent } from "@/components/poster-accent";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  dhakaDay,
  dhakaTime,
  fromPrice,
  posterUrl,
  textLang,
  type EventDetail,
} from "@/lib/events";
import { nearestTurn, placement } from "@/lib/stage";

export type HeroEvent = Pick<
  EventDetail,
  | "id"
  | "slug"
  | "title"
  | "category"
  | "version"
  | "poster"
  | "venue"
  | "next_session"
  | "starting_price"
  | "tickets"
>;
type Drag = {
  id: number;
  from: number;
  x: number;
  width: number;
  lastX: number;
  lastTime: number;
  speed: number;
  moved: boolean;
};
const posterSizes = "(max-width: 640px) 54vw, 296px";

function style(index: number, position: number, count: number) {
  const { x, z, turn, opacity, shade, order } = placement(
    index,
    position,
    count,
  );
  return {
    transform: `translate3d(calc(var(--poster) * ${x.toFixed(4)}), 0, calc(var(--poster) * ${z.toFixed(4)})) rotateY(${turn.toFixed(2)}deg)`,
    opacity: opacity.toFixed(3),
    visibility: opacity ? "visible" : "hidden",
    "z-index": String(order),
    "--shade": shade.toFixed(3),
  };
}
// React wants camelCase names; the browser's setProperty wants the real ones.
const reactStyle = ({ "z-index": zIndex, ...rest }: ReturnType<typeof style>) =>
  ({ ...rest, zIndex }) as CSSProperties;

/** Posters on a stage. The server draws the first event complete, so this reads
    and links without JavaScript. With one or two events there is one poster. */
export function Hero({ events }: { events: HeroEvent[] }) {
  const ring = events.length > 2;
  const shown = ring ? events : events.slice(0, 1);
  const count = shown.length;
  const [front, setFront] = useState(0);
  const [accents, setAccents] = useState<Record<string, string | null>>({});
  const posters = useRef<(HTMLElement | null)[]>([]);
  // The row moves every frame, so it is styled directly and not through state.
  const position = useRef(0);
  const target = useRef(0);
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);

  const place = useCallback(
    (value: number) => {
      position.current = value;
      posters.current.forEach((node, index) => {
        if (!node) return;
        for (const [name, text] of Object.entries(style(index, value, count)))
          node.style.setProperty(name, text);
      });
    },
    [count],
  );
  const turnTo = useCallback(
    (to: number) => {
      target.current = to;
      setFront(((to % count) + count) % count);
      cancelAnimationFrame(frame.current);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        place(to);
        return;
      }
      const from = position.current;
      const length = Math.min(650, 300 + 120 * Math.abs(to - from));
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / length));
        place(from + (to - from) * (1 - (1 - t) ** 3));
        if (t < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [count, place],
  );
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const event = shown[front];
  useEffect(() => {
    const image =
      posters.current[front]?.querySelector<HTMLImageElement>(
        "img[data-poster]",
      );
    if (!image) return;
    let current = true;
    void readAccent(image).then((accent) => {
      if (current) setAccents((known) => ({ ...known, [event.id]: accent }));
    });
    return () => {
      current = false;
    };
  }, [front, event.id]);

  function onKeyDown(key: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[key.key];
    if (!ring || !step || key.altKey || key.ctrlKey || key.metaKey) return;
    key.preventDefault();
    turnTo(target.current + step);
  }
  function onPointerDown(pointer: PointerEvent) {
    dragged.current = false;
    if (!ring || pointer.button !== 0 || !pointer.isPrimary) return;
    cancelAnimationFrame(frame.current);
    drag.current = {
      id: pointer.pointerId,
      from: position.current,
      x: pointer.clientX,
      width: posters.current[0]?.offsetWidth ?? 200,
      lastX: pointer.clientX,
      lastTime: pointer.timeStamp,
      speed: 0,
      moved: false,
    };
  }
  function onPointerMove(pointer: PointerEvent<HTMLElement>) {
    const now = drag.current;
    if (!now || pointer.pointerId !== now.id) return;
    const distance = pointer.clientX - now.x;
    if (!now.moved) {
      // A few pixels of wobble is still a click.
      if (Math.abs(distance) < 6) return;
      now.moved = dragged.current = true;
      pointer.currentTarget.setPointerCapture(now.id);
    }
    const time = Math.max(1, pointer.timeStamp - now.lastTime);
    now.speed = 0.6 * now.speed + 0.4 * ((pointer.clientX - now.lastX) / time);
    now.lastX = pointer.clientX;
    now.lastTime = pointer.timeStamp;
    place(now.from - distance / (now.width * 1.12));
  }
  function onPointerEnd(pointer: PointerEvent) {
    const last = drag.current;
    if (!last || pointer.pointerId !== last.id) return;
    drag.current = null;
    if (!last.moved) return turnTo(target.current);
    // Carry on a little in the direction of the throw.
    const throwing = pointer.timeStamp - last.lastTime < 80 ? last.speed : 0;
    turnTo(
      Math.round(position.current - (throwing * 160) / (last.width * 1.12)),
    );
  }

  const venue = [event.venue?.name, event.venue?.city].filter(Boolean);
  return (
    <section
      data-theme="dark"
      data-category={event.category}
      style={accentStyle(accents[event.id])}
      className="relative isolate overflow-hidden bg-background text-foreground"
    >
      <h1 className="page-title relative z-10 mx-auto max-w-6xl px-4 pt-8 text-center text-[clamp(2.9rem,8.4vw,6.75rem)] leading-[.98] sm:pt-10">
        Be part of something live.
      </h1>
      <div
        role="group"
        aria-roledescription={ring ? "carousel" : undefined}
        aria-label="Next on stage"
        onKeyDown={onKeyDown}
      >
        {/* A picture of what the card below says, so it is hidden from
            assistive technology. The buttons and arrow keys do the same job. */}
        <div
          aria-hidden
          data-testid="stage"
          className={`stage select-none ${ring ? "cursor-grab touch-pan-y active:cursor-grabbing" : ""}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onDragStart={(native) => native.preventDefault()}
          onClickCapture={(click) => {
            if (dragged.current) click.preventDefault();
          }}
        >
          <div className="stage-beam" />
          <div className="stage-pool" />
          {shown.map((item, index) => (
            <Link
              key={item.id}
              ref={(node) => {
                posters.current[index] = node;
              }}
              href={`/events/${item.slug}`}
              tabIndex={-1}
              prefetch={false}
              draggable={false}
              className="stage-poster"
              style={reactStyle(style(index, 0, count))}
              onClick={(click) => {
                if (click.defaultPrevented || index === front) return;
                click.preventDefault();
                turnTo(nearestTurn(index, target.current, count));
              }}
            >
              <EventPoster
                event={item}
                morph
                priority={index === 0}
                sizes={posterSizes}
                className="h-full shadow-overlay"
              />
              <span className="absolute inset-0 rounded-xl bg-background opacity-(--shade)" />
              {item.poster && (
                // eslint-disable-next-line @next/next/no-img-element -- The poster endpoint checks access and resizes.
                <img
                  src={posterUrl(item, 640)}
                  srcSet={posterSrcSet(item)}
                  sizes={posterSizes}
                  alt=""
                  loading="lazy"
                  className="reflection w-full rounded-xl object-cover"
                />
              )}
            </Link>
          ))}
        </div>
        <div className="relative z-10 mx-auto -mt-10 grid max-w-3xl grid-cols-[1fr_auto_auto_1fr] items-center gap-3 px-4 pb-10 sm:grid-cols-[auto_1fr_auto]">
          {ring && (
            <>
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous event"
                onClick={() => turnTo(target.current - 1)}
                className="needs-script col-start-2 rounded-full bg-background sm:col-start-1 sm:row-start-1"
              >
                <ChevronLeftIcon className="size-5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next event"
                onClick={() => turnTo(target.current + 1)}
                className="needs-script col-start-3 row-start-1 rounded-full bg-background sm:col-start-3"
              >
                <ChevronRightIcon className="size-5" />
              </Button>
            </>
          )}
          <div className="col-span-4 flex flex-col gap-4 rounded-xl border bg-card p-4 sm:col-span-1 sm:col-start-2 sm:min-h-32 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
            <div aria-live="polite" aria-atomic className="min-w-0 flex-1">
              <h2
                lang={textLang(event.title)}
                className="line-clamp-2 text-2xl sm:text-3xl"
              >
                {event.title}
              </h2>
              <p className="mt-1 text-sm">
                <span className="font-semibold text-event tabular-nums">
                  {dhakaDay(event.next_session)},{" "}
                  {dhakaTime(event.next_session)}
                </span>{" "}
                <span lang={textLang(venue.join())}>{venue.join(", ")}</span>
              </p>
            </div>
            <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-stretch sm:gap-2 sm:text-center">
              <p className="font-semibold tabular-nums">{fromPrice(event)}</p>
              <Link
                href={`/events/${event.slug}`}
                // Fetched whole and early: this is the click the page is for.
                prefetch
                aria-label={`Get tickets for ${event.title}`}
                className={buttonVariants({ size: "lg" })}
              >
                Get tickets
                <LinkPending />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
