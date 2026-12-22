import * as React from "react";
import { cn } from "@/lib/utils";

/** The ticket stub. Use it only for a real ticket or an order summary. */
function StubCard({
  children,
  tail,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  /** What sits below the perforation: a total, a code, a button. */
  tail: React.ReactNode;
}) {
  return (
    <div data-slot="stub" className={cn("stub", className)} {...props}>
      <div className="stub-body">{children}</div>
      <div className="stub-tail">{tail}</div>
    </div>
  );
}

export { StubCard };
