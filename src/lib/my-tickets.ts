import type { ConfirmedBooking, Ticket } from "@/lib/checkout";

export type MyBooking = ConfirmedBooking & {
  /** Only known for the first few bookings that are still to come. Codes stay
      out of this list. */
  tickets?: { label: string; status: Ticket["status"] }[];
};

const hour = 3_600_000;
/** A booking stays among the upcoming ones for this long after it starts, so
    nobody has to look for a ticket under "Past" at the door. */
const grace = 6 * hour;

/** Every ticket is canceled: refunded, or the organizer called it off. */
export const calledOff = (booking: MyBooking) =>
  !!booking.tickets?.length &&
  booking.tickets.every(({ status }) => status === "canceled");

/** The date changed, and the tickets do not work before the visitor answers. */
export const needsAnswer = (booking: MyBooking) =>
  !!booking.tickets?.some(({ status }) => status === "schedule_hold");

/** Soonest first, then what is over, latest first. */
export function splitBookings<T extends ConfirmedBooking>(
  bookings: T[],
  now: number,
) {
  const start = (booking: T) => Date.parse(booking.starts_at);
  const sorted = [...bookings].sort((a, b) => start(a) - start(b));
  return {
    upcoming: sorted.filter((booking) => start(booking) + grace > now),
    past: sorted.filter((booking) => start(booking) + grace <= now).reverse(),
  };
}

const dhakaDayNumber = (time: number) =>
  Math.floor((time + 6 * hour) / (24 * hour));
/** "Today", "Tomorrow" or "In 5 days", counted in Dhaka days. */
export function daysAway(value: string, now: number) {
  const start = Date.parse(value);
  if (start <= now) return "Already started";
  const days = dhakaDayNumber(start) - dhakaDayNumber(now);
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}
