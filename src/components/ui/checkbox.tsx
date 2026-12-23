import * as React from "react";
import { cn } from "@/lib/utils";

/** A native box or radio button, drawn from our own tokens. The browser's own,
    when unticked on a dark page, looks as if it were switched off. The mark is
    a shape cut from the text colour, so it needs no picture. */
function Checkbox({
  className,
  type = "checkbox",
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & {
  type?: "checkbox" | "radio";
}) {
  return (
    <input
      type={type}
      data-slot="checkbox"
      className={cn(
        "tick size-5 shrink-0",
        type === "radio" ? "rounded-full" : "rounded-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Checkbox };
