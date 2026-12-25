import type { EventDetail } from "@/lib/events";
import type { GuestList, Invitation } from "@/lib/guests";
import { labAddress, labEvent, labId, labSlug } from "./fixtures";

const day = 24 * 3_600_000;
const later = (days: number) => new Date(Date.now() + days * day).toISOString();

/** The small event, made private. */
export const labPrivate = (): EventDetail => ({
  ...labEvent(labSlug.small)!,
  visibility: "private",
});
export const labInvitation = (
  state: Invitation["state"],
  used = 0,
  number = 1,
  email = "nadia@example.com",
): Invitation => ({
  id: labId(30, number),
  email,
  ticket_limit: number === 1 ? 4 : number,
  reply_by: later(state === "expired" ? -1 : 5),
  state,
  answered_at: state === "open" || state === "expired" ? null : later(-2),
  used,
});
/** One guest of every kind. */
export const labGuests = (): GuestList => ({
  places: 24,
  promised: 12,
  guests: [
    labInvitation("open"),
    labInvitation("accepted", 2, 2, "arif@example.com"),
    labInvitation("accepted", 0, 6, labAddress),
    labInvitation("declined", 0, 3, "bela@example.com"),
    labInvitation("withdrawn", 0, 5, "tanvir@example.com"),
    labInvitation("expired", 0, 8, "rupa@example.com"),
  ],
});
