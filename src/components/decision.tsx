"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import type { QueueItem } from "@/components/review-queue";
import { cn } from "@/lib/utils";

/** Stays at the bottom of the window while the page above it scrolls. */
export function DecisionBar({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        // Zoomed in, or on a phone held sideways, it would fill the window.
        "bottom-bar sticky bottom-0 z-10 -mx-4 [@media(height<30rem)]:static mt-10 border-t bg-background px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-0 sm:px-0 @3xl:pt-4",
        // On a phone the box for words is one line until there are some, so that
        // the page above it can be read.
        "@max-3xl:[&_textarea]:field-sizing-content @max-3xl:[&_textarea]:max-h-40 @max-3xl:[&_textarea]:min-h-11",
      )}
    >
      {children}
    </section>
  );
}

/** What was decided, and what to look at next. Takes the focus, because the
    buttons that led here are gone. */
export function Decided({
  title,
  next,
  done,
}: {
  title: string;
  next: QueueItem | null;
  /** Where to go when nothing waits any more. */
  done: { href: string; label: string };
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const to = next ?? done;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div>
        <h2
          ref={heading}
          tabIndex={-1}
          className="flex items-center gap-2 text-xl outline-none"
        >
          <CheckCircledIcon aria-hidden className="size-5 text-primary" />
          {title}
        </h2>
        {!next && <p className="subtle mt-0.5">Nothing else is waiting.</p>}
      </div>
      <Link
        href={to.href}
        className={buttonVariants({ className: "max-w-full" })}
      >
        <span lang={next?.lang} className="truncate">
          {next ? `Next: ${next.title}` : done.label}
        </span>
      </Link>
    </div>
  );
}
