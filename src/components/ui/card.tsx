import * as React from "react";
import * as Slot from "radix-ui/slot";
import { cn } from "@/lib/utils";

/** `interactive` is for a card that is one link; pair it with `asChild`. */
function Card({
  className,
  asChild = false,
  interactive = false,
  ...props
}: React.ComponentProps<"div"> & { asChild?: boolean; interactive?: boolean }) {
  const Comp = asChild ? Slot.Root : "div";
  return (
    <Comp
      data-slot="card"
      className={cn(
        "rounded-xl border bg-card text-card-foreground",
        interactive &&
          "transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-input hover:shadow-raised",
        className,
      )}
      {...props}
    />
  );
}
function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("space-y-1.5 p-5 sm:p-6", className)} {...props} />;
}
function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return <h3 className={cn("text-xl", className)} {...props} />;
}
function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("px-5 pb-5 sm:px-6 sm:pb-6", className)} {...props} />
  );
}
function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 border-t px-5 py-4 sm:px-6",
        className,
      )}
      {...props}
    />
  );
}

export { Card, CardHeader, CardTitle, CardContent, CardFooter };
