import * as React from "react";
import { CheckIcon } from "@radix-ui/react-icons";
import { cn } from "@/lib/utils";

/** Shows where someone is in a fixed sequence. It is not navigation. */
function Stepper({
  steps,
  current,
  label = "Progress",
  className,
}: {
  steps: string[];
  /** Index of the step in progress; `steps.length` means all are done. */
  current: number;
  label?: string;
  className?: string;
}) {
  return (
    <ol aria-label={label} className={cn("flex w-full gap-2", className)}>
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={step}
            aria-current={active ? "step" : undefined}
            className={cn(
              "flex min-w-0 flex-1 flex-col gap-2 border-t-3 pt-2.5 text-sm",
              done || active ? "border-primary" : "border-border",
              active ? "font-semibold" : "text-muted-foreground",
            )}
          >
            <span className="flex items-start gap-1.5">
              {done ? (
                <CheckIcon
                  aria-hidden
                  className="mt-0.5 shrink-0 text-primary"
                />
              ) : (
                <span aria-hidden className="tabular-nums">
                  {index + 1}
                </span>
              )}
              <span className="min-w-0">{step}</span>
              {done && <span className="sr-only">(done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export { Stepper };
