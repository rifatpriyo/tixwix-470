import type { z } from "zod";
import type { catalogueSchema, draftSchema } from "./event-schemas";

export const categories = [
  "sports",
  "concert",
  "movie",
  "comedy",
  "other",
] as const;
export const eventStatuses = [
  "draft",
  "changes_requested",
  "pending_review",
  "published",
] as const;
export type EventStatus = (typeof eventStatuses)[number];
export const visibilities = ["public", "private"] as const;
export type Visibility = (typeof visibilities)[number];
export type EventRecord = {
  id: string;
  host_id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  organizer_name: string;
  status: EventStatus;
  version: number;
  created_at: string;
  updated_at: string;
  /** Missing where the database has no private events yet: then all are public. */
  visibility?: Visibility;
  /** The most tickets for one customer, or null for no limit. Missing where the
      database has one showtime and one ticket type for the editor, and neither
      halls nor sale dates: see knowsLists. */
  customer_limit?: number | null;
};
export type SaleTimes = {
  /** Left out or null when there is no limit. */
  sale_starts_at?: string | null;
  sale_ends_at?: string | null;
};
export type EventDetail = EventRecord & {
  venue: {
    name: string;
    address: string;
    city: string;
    /** Empty for the main hall. */
    hall?: string;
  } | null;
  sessions: {
    id: string;
    starts_at: string | null;
    ends_at: string | null;
    canceled_at?: string | null;
  }[];
  tickets: ({
    id: string;
    name: string;
    price_minor: number | null;
    capacity: number | null;
    kind?: "numbered" | "general_admission";
  } & SaleTimes)[];
  poster: string | null;
  next_session: string | null;
  starting_price: number | null;
  /** Only the catalogue sends this, and only from browse_events. */
  booking?: "open" | "sold_out" | "closed";
};
/** Whether the database keeps several showtimes and ticket types for the editor,
    with halls, sale dates and a limit for each customer. */
export const knowsLists = (event: Pick<EventRecord, "customer_limit">) =>
  event.customer_limit !== undefined;
export type EventSession = EventDetail["sessions"][number];
export type EventReview = {
  id: string;
  event_id: string;
  actor_id: string | null;
  previous_status: EventStatus | null;
  new_status: EventStatus;
  feedback: string | null;
  created_at: string;
};
export type EventInput = z.infer<typeof draftSchema>;
/** A little under 4.5 MB, where Vercel stops an upload before the site sees it. */
export const posterLimit = 4 * 1024 * 1024;
export const posterWidths = [320, 640, 960, 1280] as const;
/** `v` lets the browser keep its copy until the event changes. */
export const posterUrl = (
  event: Pick<EventDetail, "id" | "version">,
  width: (typeof posterWidths)[number],
) => `/api/event-posters/${event.id}?v=${event.version}&w=${width}`;
/** Enough of an event to show its poster and colour, and to link to it. */
export type EventLook = Pick<
  EventDetail,
  "id" | "slug" | "category" | "poster" | "version"
>;
export type CatalogueFilters = z.infer<typeof catalogueSchema>;
export const dhakaInput = (value?: string | null) =>
  value
    ? new Date(new Date(value).getTime() + 21600000).toISOString().slice(0, 16)
    : "";
export const dhakaDate = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Dhaka",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "Schedule not set";
const dhakaParts = (value: string, options: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", ...options })
      .formatToParts(new Date(value))
      .map(({ type, value: text }) => [type, text]),
  );
/** "Thu 24 Dec", with the year only when it is not this one. Built from parts,
    because browsers and Node.js punctuate the ready-made format differently. */
export function dhakaDay(value: string | null) {
  if (!value) return "Date not set";
  const part = dhakaParts(value, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const year = dhakaParts(new Date().toISOString(), { year: "numeric" }).year;
  return `${part.weekday} ${part.day} ${part.month}${part.year === year ? "" : ` ${part.year}`}`;
}
/** "19:00" */
export function dhakaTime(value: string | null) {
  if (!value) return "Time not set";
  const { hour, minute } = dhakaParts(value, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${hour}:${minute}`;
}
/** Why a session cannot be booked, or null when it can. */
export const sessionClosed = (session: EventSession, now: number) =>
  session.canceled_at
    ? "Canceled"
    : !session.starts_at
      ? "Not scheduled"
      : session.ends_at && Date.parse(session.ends_at) <= now
        ? "Ended"
        : Date.parse(session.starts_at) <= now
          ? "Started"
          : null;
export const bdt = (minor: number | null) =>
  minor === null
    ? "Price not set"
    : `BDT ${(minor / 100).toLocaleString("en-BD", { maximumFractionDigits: 2 })}`;
/** Whether a ticket type is on sale. The database decides the same way: the
    start belongs to the sale and the end does not. */
export const saleState = (ticket: SaleTimes, now: number) =>
  ticket.sale_ends_at && Date.parse(ticket.sale_ends_at) <= now
    ? "ended"
    : ticket.sale_starts_at && Date.parse(ticket.sale_starts_at) > now
      ? "soon"
      : "open";
/** What to say about the sale of a ticket type, in Dhaka time, or null when
    there is nothing to say. */
export function saleNote(ticket: SaleTimes, now: number) {
  const state = saleState(ticket, now);
  const time = (value?: string | null) =>
    `${dhakaDay(value!)}, ${dhakaTime(value!)}`;
  if (state === "ended") return "Sale ended";
  if (state === "soon") return `On sale from ${time(ticket.sale_starts_at)}`;
  return ticket.sale_ends_at ? `Until ${time(ticket.sale_ends_at)}` : null;
}
/** The lowest price, for a card, without ticket types whose sale has ended.
    "Free" only when no ticket costs anything. */
export function fromPrice(
  event: Pick<EventDetail, "starting_price" | "tickets">,
  now = Date.now(),
) {
  const left = event.tickets.filter((t) => saleState(t, now) !== "ended");
  if (event.tickets.length && !left.length) return "Sale ended";
  if (left.length && left.every((t) => t.price_minor === 0)) return "Free";
  return event.starting_price === null
    ? "Price not set"
    : `From ${bdt(event.starting_price)}`;
}
/** "Star Hall, Hall 2" */
export const venueName = (venue: { name: string; hall?: string }) =>
  [venue.name, venue.hall].filter(Boolean).join(", ");
export const byStart = (a: EventSession, b: EventSession) =>
  Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? "") ||
  Number(!a.starts_at) - Number(!b.starts_at) ||
  a.id.localeCompare(b.id);
/** Marks Bangla text so browsers and screen readers handle it as Bangla. */
export const textLang = (text: string) =>
  /[\u0980-\u09ff]/.test(text) ? "bn" : undefined;
const taka = (minor: number | null) => (minor === null ? null : minor / 100);
export function eventInput(event: EventDetail): EventInput {
  const lists = knowsLists(event);
  const sessions = lists ? event.sessions.toSorted(byStart) : event.sessions;
  return {
    title: event.title,
    description: event.description,
    category: event.category as EventInput["category"],
    venue_name: event.venue?.name ?? "",
    address: event.venue?.address ?? "",
    city: event.venue?.city ?? "",
    starts_at: dhakaInput(sessions[0]?.starts_at),
    ends_at: dhakaInput(sessions[0]?.ends_at),
    ticket_name: event.tickets[0]?.name ?? "",
    price: taka(event.tickets[0]?.price_minor ?? null),
    capacity: event.tickets[0]?.capacity ?? null,
    ...(event.visibility && { visibility: event.visibility }),
    ...(lists && {
      hall: event.venue?.hall ?? "",
      customer_limit: event.customer_limit,
      sessions: sessions.map(({ id, starts_at, ends_at }) => ({
        id,
        starts_at: dhakaInput(starts_at),
        ends_at: dhakaInput(ends_at),
      })),
      tickets: event.tickets.map((ticket) => ({
        id: ticket.id,
        name: ticket.name,
        price: taka(ticket.price_minor),
        capacity: ticket.capacity,
        sale_starts_at: dhakaInput(ticket.sale_starts_at),
        sale_ends_at: dhakaInput(ticket.sale_ends_at),
      })),
    }),
  };
}
