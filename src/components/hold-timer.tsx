"use client";

import { ClockIcon } from "@radix-ui/react-icons";
import { clock, lastCall } from "@/lib/hold";
import { cn } from "@/lib/utils";

/** The time left to pay. Quiet until the last two minutes. The number is not
    read out every second: `spoken` says it at 5, 2 and 1 minutes. */
export function HoldTimer({
  remaining,
  length,
  until,
  spoken,
  className,
}: {
  remaining: number;
  /** The whole hold, in seconds. */
  length: number;
  /** Clock time at which it ends, for example "19:42". */
  until: string;
  spoken: string;
  className?: string;
}) {
  const soon = remaining <= lastCall;
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border bg-card transition-colors",
        soon && "border-urgent",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4 px-4 py-2.5">
        <p className="flex min-w-0 items-center gap-2.5 text-sm">
          <ClockIcon
            aria-hidden
            className={cn("size-4 shrink-0", soon && "text-urgent")}
          />
          <span>
            {soon
              ? "Pay soon to keep your tickets. "
              : "Your tickets are held. "}
            <span className="text-muted-foreground">
              Until {until}, Dhaka time.
            </span>
          </span>
        </p>
        <p
          role="timer"
          aria-label="Reservation time remaining"
          className={cn(
            "shrink-0 font-display text-2xl font-bold tabular-nums",
            soon && "text-urgent",
          )}
        >
          {clock(remaining)}
        </p>
      </div>
      <div aria-hidden className="h-1 bg-muted">
        <div
          className={cn(
            "h-full origin-left transition-transform duration-250 ease-linear",
            soon ? "bg-urgent" : "bg-primary",
          )}
          style={{
            transform: `scaleX(${Math.min(1, Math.max(0, remaining / Math.max(1, length)))})`,
          }}
        />
      </div>
      <p role="status" className="sr-only">
        {spoken}
      </p>
    </div>
  );
}
