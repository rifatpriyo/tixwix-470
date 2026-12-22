"use client";

import { useEffect, useId, useRef } from "react";
import {
  dhakaDay,
  dhakaTime,
  sessionClosed,
  type EventSession,
} from "@/lib/events";

/** Days across, times below. Native radio buttons, so arrow keys, screen
    readers and touch all work without extra code. */
export function SessionPicker({
  sessions,
  value,
  onChange,
  disabled,
  now,
}: {
  /** Earliest first. */
  sessions: EventSession[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  now: number;
}) {
  const name = useId();
  const strip = useRef<HTMLDivElement>(null);
  // Past sessions come first, so start at the chosen one. Only the strip
  // moves: scrollIntoView would also move the page.
  useEffect(() => {
    const day = strip.current
      ?.querySelector("input:checked")
      ?.closest<HTMLElement>("[data-day]");
    if (day && strip.current) strip.current.scrollLeft = day.offsetLeft - 4;
  }, []);
  const days = new Map<string, EventSession[]>();
  for (const session of sessions) {
    const day = dhakaDay(session.starts_at);
    days.set(day, [...(days.get(day) ?? []), session]);
  }
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-3 text-sm font-medium">Session (Asia/Dhaka)</legend>
      <div
        ref={strip}
        className="relative -mx-1 flex gap-6 overflow-x-auto px-1 pt-1 pb-2"
      >
        {[...days].map(([day, times]) => {
          const [weekday, ...date] = day.split(" ");
          return (
            <div key={day} data-day className="shrink-0">
              <p className="mb-2 leading-tight">
                <span className="block text-sm text-muted-foreground">
                  {weekday}
                </span>
                <span className="font-display text-2xl font-bold [font-stretch:80%]">
                  {date.join(" ")}
                </span>
              </p>
              <div className="flex gap-2">
                {times.map((session) => {
                  const closed = sessionClosed(session, now);
                  return (
                    <label
                      key={session.id}
                      className="relative flex min-h-12 min-w-20 cursor-pointer flex-col items-center justify-center rounded-md border border-input bg-field px-3 text-center transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:border-dashed has-disabled:bg-transparent has-disabled:text-muted-foreground"
                    >
                      <input
                        type="radio"
                        name={name}
                        value={session.id}
                        checked={session.id === value}
                        disabled={!!closed}
                        onChange={() => onChange(session.id)}
                        aria-label={`${day}, ${dhakaTime(session.starts_at)}${closed ? `, ${closed.toLowerCase()}` : ""}`}
                        className="absolute inset-0 size-full cursor-[inherit] opacity-0"
                      />
                      <span
                        className={`font-semibold tabular-nums ${closed === "Canceled" ? "line-through" : ""}`}
                      >
                        {dhakaTime(session.starts_at)}
                      </span>
                      {closed && <span className="text-xs">{closed}</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
