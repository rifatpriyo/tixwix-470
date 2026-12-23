"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** A row of links that scrolls sideways when it does not fit. It starts with
    the current one in the middle, and brings along the one the keyboard is on:
    browsers leave a link alone that is only partly in view. */
export function ScrollStrip({
  current,
  className,
  children,
}: {
  /** Changes when another link becomes the current one. */
  current?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const centre = (link: HTMLElement | null | undefined) => {
    const box = strip.current;
    if (box && link)
      box.scrollLeft =
        link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;
  };
  useEffect(
    () => centre(strip.current?.querySelector<HTMLElement>("[aria-current]")),
    [current],
  );
  return (
    <div
      ref={strip}
      // A press gives the focus too, and must not move what is being pressed.
      onFocus={({ target }) => {
        if (target.matches(":focus-visible")) centre(target);
      }}
      className={cn(
        "relative flex [scrollbar-width:none] overflow-x-auto",
        className,
      )}
    >
      {children}
    </div>
  );
}
