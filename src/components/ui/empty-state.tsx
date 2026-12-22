import * as React from "react";
import { cn } from "@/lib/utils";

/** Says what is missing and what to do about it. */
function EmptyState({
  title,
  description,
  icon,
  heading: Heading = "h2",
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  heading?: "h1" | "h2" | "h3";
  className?: string;
  /** The next step, usually one button or link. */
  children?: React.ReactNode;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed border-input px-6 py-12 text-center",
        className,
      )}
    >
      {icon && (
        <span
          aria-hidden
          className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary [&_svg]:size-5"
        >
          {icon}
        </span>
      )}
      <Heading className="text-2xl">{title}</Heading>
      {description && (
        <p className="max-w-md text-muted-foreground">{description}</p>
      )}
      {children && (
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  );
}

export { EmptyState };
