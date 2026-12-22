import * as React from "react";
import {
  CheckCircledIcon,
  CrossCircledIcon,
  ExclamationTriangleIcon,
  InfoCircledIcon,
} from "@radix-ui/react-icons";
import { cn } from "@/lib/utils";

const tones = {
  info: ["bg-secondary text-secondary-foreground", InfoCircledIcon],
  success: ["bg-success-soft text-success-soft-foreground", CheckCircledIcon],
  warning: [
    "bg-warning-soft text-warning-soft-foreground",
    ExclamationTriangleIcon,
  ],
  danger: ["bg-danger-soft text-danger-soft-foreground", CrossCircledIcon],
} as const;
export type Tone = keyof typeof tones;

/** A message inside the page. Pass `role="alert"` or `role="status"` when it
    appears in answer to something the person did. */
function Notice({
  tone = "info",
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { tone?: Tone }) {
  const [colors, Icon] = tones[tone];
  return (
    <div
      data-slot="notice"
      className={cn("flex gap-3 rounded-lg p-4 text-sm", colors, className)}
      {...props}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1 break-words">{children}</div>
    </div>
  );
}

export { Notice, tones };
