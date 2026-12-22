"use client";

import { useEffect, useRef } from "react";
import { outcomes, type Outcome, type Place, type Tone } from "@/lib/check-in";
import { textLang } from "@/lib/events";
import { cn } from "@/lib/utils";

const fills: Record<Tone, string> = {
  pass: "bg-pass text-pass-foreground",
  hold: "bg-hold text-hold-foreground",
  stop: "bg-stop text-stop-foreground",
  none: "bg-background text-foreground",
};
/** A shape for each answer, so that nobody has to know the colours. */
const signs: Record<Tone, string> = {
  pass: "M4.5 12.8l5 5L19.5 7",
  hold: "M12 4v10.5M12 19.4v.1",
  stop: "M6 6l12 12M18 6L6 18",
  none: "M8.2 8.6a3.9 3.9 0 1 1 5.6 3.5c-1.2.6-1.8 1.4-1.8 2.8M12 19.4v.1",
};
const button =
  "inline-flex min-h-13 w-full items-center justify-center rounded-md border-2 border-current px-6 text-base font-semibold transition-colors hover:bg-current/10 focus-visible:outline-current";

/** The answer about one ticket, over the whole screen. */
export function DoorResult({
  outcome,
  detail,
  place,
  onContinue,
  onRetry,
  next,
  still,
}: {
  outcome: Outcome;
  /** Where the person sits, when the answer says so. */
  place?: Place | null;
  detail: React.ReactNode;
  onContinue: () => void;
  /** Asks about the same ticket again. */
  onRetry?: () => void;
  /** What continuing leads to. */
  next: string;
  /** Stays on the page and leaves the focus alone, for the design lab. */
  still?: boolean;
}) {
  const { tone, title, stay } = outcomes[outcome];
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!still) main.current?.focus({ preventScroll: true });
  }, [still]);
  useEffect(() => {
    if (still || !stay) return;
    const timer = window.setTimeout(onContinue, stay);
    return () => window.clearTimeout(timer);
  }, [still, stay, onContinue]);
  return (
    <div
      data-tone={tone}
      // Anywhere on the screen will do, for a thumb that is not looking. A
      // ticket nobody knows about needs a real choice.
      onClick={onRetry ? undefined : onContinue}
      className={cn(
        "absolute inset-0 grid grid-rows-[1fr_auto] gap-6 overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center",
        fills[tone],
      )}
    >
      <div className="flex flex-col items-center justify-center gap-5">
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-[min(44cqw,34cqh)] shrink-0 animate-in duration-200 zoom-in-75"
        >
          <path d={signs[tone]} />
        </svg>
        <h2 className="max-w-xl text-4xl sm:text-6xl">{title}</h2>
        {place && (
          <p className="max-w-xl">
            <span
              lang={textLang(place.label)}
              className="block font-display text-3xl leading-tight font-bold break-words tabular-nums sm:text-4xl"
            >
              {place.label}
            </span>
            {place.category && (
              <span
                lang={textLang(place.category)}
                className="block text-lg font-medium"
              >
                {place.category}
              </span>
            )}
          </p>
        )}
        <div className="max-w-md text-lg font-medium">{detail}</div>
      </div>
      <div className="mx-auto grid w-full max-w-md gap-3">
        {onRetry && (
          <button type="button" ref={main} className={button} onClick={onRetry}>
            Try again
          </button>
        )}
        <button
          type="button"
          ref={onRetry ? undefined : main}
          className={cn(button, onRetry && "border-transparent")}
          onClick={(event) => {
            event.stopPropagation();
            onContinue();
          }}
        >
          {next}
        </button>
        {stay && !still && (
          <span
            aria-hidden
            style={{ animationDuration: `${stay}ms` }}
            className="door-clock h-1 rounded-full bg-current motion-reduce:hidden"
          />
        )}
      </div>
    </div>
  );
}
