import * as React from "react";
import { CheckIcon, Cross2Icon } from "@radix-ui/react-icons";
import { cn } from "@/lib/utils";

/** Shows where someone is in a fixed sequence. It is not navigation. With
    `times` it tells what happened to something, and when. */
function Stepper({
  steps,
  current,
  label = "Progress",
  times,
  failed = false,
  className,
}: {
  steps: string[];
  /** Index of the step in progress; `steps.length` means all are done. */
  current: number;
  label?: string;
  /** One for each step, as words. Steps still to come have none. */
  times?: (string | null)[];
  /** The last step that is done went wrong. */
  failed?: boolean;
  className?: string;
}) {
  return (
    <ol aria-label={label} className={cn("flex w-full gap-2", className)}>
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        const wrong = failed && index === current - 1;
        const Mark = wrong ? Cross2Icon : CheckIcon;
        return (
          <li
            key={step}
            aria-current={active ? "step" : undefined}
            className={cn(
              "flex min-w-0 flex-1 flex-col gap-2 border-t-3 pt-2.5 text-sm",
              wrong
                ? "border-destructive"
                : done || active
                  ? "border-primary"
                  : "border-border",
              active || (times && done)
                ? "font-semibold"
                : "text-muted-foreground",
            )}
          >
            <span className="flex items-start gap-1.5">
              {done ? (
                <Mark
                  aria-hidden
                  className={cn(
                    "mt-0.5 shrink-0",
                    wrong ? "text-destructive" : "text-primary",
                  )}
                />
              ) : (
                <span aria-hidden className="tabular-nums">
                  {index + 1}
                </span>
              )}
              <span className="min-w-0">{step}</span>
              {done && <span className="sr-only">(done)</span>}
            </span>
            {times?.[index] && (
              <span className="-mt-1 font-normal text-muted-foreground tabular-nums">
                {times[index]}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export { Stepper };
