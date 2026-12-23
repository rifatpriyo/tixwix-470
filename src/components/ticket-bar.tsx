"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";

/** Keeps the price and the next step in reach on a phone, and gets out of the
    way as soon as the ticket section is on screen. */
export function TicketBar({
  price,
  action,
}: {
  price: string;
  action: string;
}) {
  const [needed, setNeeded] = useState(true);
  useEffect(() => {
    const section = document.getElementById("tickets");
    if (!section) return;
    const watcher = new IntersectionObserver(
      ([entry]) =>
        // Also gone once the section has been scrolled past.
        setNeeded(!entry.isIntersecting && entry.boundingClientRect.top > 0),
      { rootMargin: "0px 0px -96px 0px" },
    );
    watcher.observe(section);
    return () => watcher.disconnect();
  }, []);
  return (
    <div
      inert={!needed}
      data-testid="ticket-bar"
      className={`bottom-bar fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-overlay transition-transform duration-250 md:hidden ${needed ? "" : "translate-y-full"}`}
    >
      <p className="font-semibold tabular-nums">{price}</p>
      <a href="#tickets" className={buttonVariants({ size: "lg" })}>
        {action}
      </a>
    </div>
  );
}
