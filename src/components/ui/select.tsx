import * as React from "react";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { cn } from "@/lib/utils";

/** A native select: phones open their own picker and forms work without
    JavaScript. `className` sizes the box; the select fills it. */
function Select({
  className,
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <span data-slot="select" className={cn("relative block w-full", className)}>
      <select className="control h-11 appearance-none pr-9" {...props}>
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}

export { Select };
