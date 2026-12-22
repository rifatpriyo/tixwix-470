import type { EventLook } from "@/lib/events";
import type { MyBooking } from "@/lib/my-tickets";
import type { Notice, WaitlistEntry } from "@/lib/post-purchase";

/** What the account page shows first. A part that is missing could not be read;
    `null` and an empty list mean that there is nothing. */
export type AccountHome = {
  next?: { booking: MyBooking; look: EventLook | null } | null;
  offers?: WaitlistEntry[];
  unread?: Notice[];
};
