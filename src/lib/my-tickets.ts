import type { ConfirmedBooking, Ticket } from "@/lib/checkout";
import { byLabel } from "@/lib/utils";

export type MyBooking = ConfirmedBooking & {
  /** Only known for the first few bookings that are still to come. Codes stay
      out of this list. */
  tickets?: { label: string; status: Ticket["status"] }[];
};

/** What somebody was given for one session, however many tickets, from however
    many people. */
export type GivenTickets = {
  /** That of its first ticket. */
  id: string;
  session_id: string;
  event_id?: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  /** Display names. Empty when nobody has one. */
  from: string[];
  /** Codes stay out of this list too. */
  tickets: { id: string; label: string; status: Ticket["status"] }[];
};
/** What My tickets lists: what this person bought, and what they were given. */
export type MyEntry = MyBooking | GivenTickets;
export const isGiven = (entry: MyEntry): entry is GivenTickets =>
  "session_id" in entry;

export function givenTickets(tickets: Ticket[]): GivenTickets[] {
  const sessions = new Map<string, Ticket[]>();
  for (const ticket of byLabel(tickets))
    sessions.set(ticket.session_id, [
      ...(sessions.get(ticket.session_id) ?? []),
      ticket,
    ]);
  return [...sessions.values()].map((group) => {
    const [{ id, session_id, event_id, event_title, venue_name, starts_at }] =
      group;
    return {
      id,
      session_id,
      event_id,
      event_title,
      venue_name,
      starts_at,
      from: [
        ...new Set(
          group.flatMap(({ transfer }) => transfer?.received_from ?? []),
        ),
      ],
      tickets: group.map(({ id, label, status }) => ({ id, label, status })),
    };
  });
}

const hour = 3_600_000;
/** A booking stays among the upcoming ones for this long after it starts, so
    nobody has to look for a ticket under "Past" at the door. */
const grace = 6 * hour;

/** Every ticket is canceled: refunded, or the organizer called it off. */
export const calledOff = (entry: MyEntry) =>
  !!entry.tickets?.length &&
  entry.tickets.every(({ status }) => status === "canceled");

/** The tickets that still are this person's and were not canceled. Undefined
    when nothing is known about them. */
export const ownTickets = (entry: MyEntry) =>
  entry.tickets?.filter(
    ({ status }) => status !== "canceled" && status !== "passed_on",
  );

/** The buyer passed tickets on and has none left. */
export const passedOn = (entry: MyEntry) =>
  !!entry.tickets?.some(({ status }) => status === "passed_on") &&
  !ownTickets(entry)?.length;

/** Whether it can be somebody's next event. One whose tickets are not known can. */
export const stillOn = (entry: MyEntry) =>
  !calledOff(entry) && !passedOn(entry);

/** The date changed, and the tickets do not work before the visitor answers.
    Only a buyer is asked. */
export const needsAnswer = (entry: MyEntry) =>
  !isGiven(entry) &&
  !!entry.tickets?.some(({ status }) => status === "schedule_hold");

/** Soonest first, then what is over, latest first. */
export function splitBookings<T extends { starts_at: string }>(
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
