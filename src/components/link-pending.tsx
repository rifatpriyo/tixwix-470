"use client";

import { useLinkStatus } from "next/link";

/** Put this inside a link to a public page. Those pages have no loading screen,
    so that they arrive whole, also without JavaScript. This thin bar at the top
    of the window says the click was heard. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="link-pending" /> : null;
}
