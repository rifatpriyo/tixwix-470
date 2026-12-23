import type { EventLook } from "@/lib/events";
import type { MyEntry } from "@/lib/my-tickets";
import type { Notice, WaitlistEntry } from "@/lib/post-purchase";
import type { Transfer } from "@/lib/transfers";

/** What the account page shows first. A part that is missing could not be read;
    `null` and an empty list mean that there is nothing. */
export type AccountHome = {
  next?: { booking: MyEntry; look: EventLook | null } | null;
  /** From the waitlist. */
  offers?: WaitlistEntry[];
  /** Tickets that other people want to give this person. */
  ticketOffers?: Transfer[];
  unread?: Notice[];
};
