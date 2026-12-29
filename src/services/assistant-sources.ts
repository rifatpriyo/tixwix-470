import "server-only";
import { kinds, type KnowledgeEntry } from "@/lib/assistant";
import { topics, type BuyerComplaint } from "@/lib/complaints";
import {
  bdt,
  byStart,
  dhakaDay,
  dhakaTime,
  saleNote,
  sessionClosed,
  venueName,
  type EventDetail,
} from "@/lib/events";
import { platformRules } from "@/lib/platform-rules";
import {
  policyTerms,
  type BookingCare,
  type RefundPolicy,
} from "@/lib/post-purchase";

export type Source = { title: string; text: string };
export type Known = {
  refund_policy: RefundPolicy;
  free: { session_id: string; category_id: string; free: number }[];
  entries: Pick<KnowledgeEntry, "kind" | "title" | "body">[];
};
/** The visitor's own booking, read with their own sign-in. */
export type OwnBooking = {
  care: BookingCare;
  complaints: BuyerComplaint[] | null;
};

const price = (minor: number | null) =>
  minor === 0 ? "BDT 0, which is free" : bdt(minor);
const when = (value: string | null) =>
  value ? `${dhakaDay(value)}, ${dhakaTime(value)}` : "time not set";

function eventSources(
  event: EventDetail,
  { refund_policy, free }: Known,
  now: number,
): Source[] {
  const { venue } = event;
  const left = (session: string, category: string) =>
    free.find((x) => x.session_id === session && x.category_id === category)
      ?.free ?? 0;
  return [
    {
      title: "About this event",
      text: `${event.title} (${event.category}). ${event.description}`,
    },
    {
      title: "Venue",
      text: venue
        ? [venueName(venue), venue.address, venue.city]
            .filter(Boolean)
            .join(", ")
        : "Not set.",
    },
    {
      title: "Showtimes and free places",
      text: event.sessions
        .toSorted(byStart)
        .map((session) => {
          const closed = sessionClosed(session, now);
          const time = `${when(session.starts_at)} to ${dhakaTime(session.ends_at)}`;
          return closed
            ? `${time}: ${closed}, not for sale.`
            : `${time}: ${event.tickets.map(({ id, name }) => `${left(session.id, id)} × ${name}`).join(", ")} can be bought now.`;
        })
        .join("\n"),
    },
    {
      title: "Tickets and prices",
      text: [
        ...event.tickets.map((ticket) =>
          [
            `${ticket.name}: ${price(ticket.price_minor)}`,
            ticket.kind === "numbered" ? "numbered seats" : "no fixed seat",
            saleNote(ticket, now) ?? "on sale",
          ].join(", "),
        ),
        event.customer_limit &&
          `At most ${event.customer_limit} for each customer.`,
      ]
        .filter(Boolean)
        .join("\n"),
    },
    {
      title: "Refund policy of this event",
      text: `For a ticket bought now: ${policyTerms(refund_policy)}`,
    },
  ];
}

/** No name, address, ticket code or id: only what is said on the page about
    seats, money and states. */
function bookingSources({ care, complaints }: OwnBooking): Source[] {
  const labels = new Map(care.options.map(({ id, label }) => [id, label]));
  const { schedule, terms } = care;
  return [
    {
      title: "Your booking",
      text: [
        `The customer's own booking, for ${when(care.effective_start)}.`,
        ...care.options.map(
          (ticket) =>
            `Ticket ${ticket.label}: ${bdt(ticket.paid_minor)} paid. ${
              ticket.eligible
                ? `Can be refunded now: ${bdt(ticket.refund_minor)} back.`
                : `Cannot be refunded now. ${ticket.reason ?? ""}`
            }`,
        ),
        terms?.cutoff_hours !== undefined &&
          `Refund policy of this booking: ${policyTerms({ cutoff_hours: terms.cutoff_hours, refund_percent: terms.refund_percent })}`,
        schedule &&
          (schedule.action === "cancel"
            ? "The organizer canceled this session."
            : `The organizer moved this session from ${when(schedule.old_start)} to ${when(schedule.new_start)}. The customer's answer: ${schedule.decision ?? "none"}.`),
      ]
        .filter(Boolean)
        .join("\n"),
    },
    {
      title: "Your refunds",
      text:
        care.refunds
          .map(
            (refund) =>
              `${bdt(refund.amount_minor)} for ${refund.items.map(({ ticket_id }) => labels.get(ticket_id) ?? "a ticket").join(", ")}, asked for on ${when(refund.created_at)}: ${refund.state}.`,
          )
          .join("\n") || "No refund was asked for.",
    },
    ...(complaints
      ? [
          {
            title: "Your complaints",
            text:
              complaints
                .map(
                  (one) =>
                    `Case ${one.number} about ${topics[one.topic].toLowerCase()}, opened on ${when(one.opened_at)}: ${one.state.replace("_", " ")}${one.outcome ? `, ${one.outcome}` : ""}.`,
                )
                .join("\n") || "No complaint about this booking.",
          },
        ]
      : []),
  ];
}

const bookings = {
  open: "Tickets can be bought now.",
  sold_out: "Sold out.",
  closed: "Not on sale now.",
};
const start = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most).trimEnd()}…` : text;
/** What the list of events says about one, and how its page begins. */
const inShort = (event: EventDetail): Source => ({
  title: event.title,
  text: [
    `${event.category} event. Next showtime: ${when(event.next_session)}${event.sessions.length > 1 ? ", and there are more" : ""}.`,
    event.venue &&
      `At ${[venueName(event.venue), event.venue.city].filter(Boolean).join(", ")}.`,
    event.starting_price !== null &&
      `Tickets from ${price(event.starting_price)}.`,
    event.booking && bookings[event.booking],
    start(event.description.replace(/\s+/g, " "), 300),
  ]
    .filter(Boolean)
    .join(" "),
});

/** Everything the assistant may answer from, in the order it is numbered. */
export function assistantSources({
  event,
  known,
  booking = null,
  others = [],
  all = [],
  named = false,
  now = Date.now(),
}: {
  /** The event that the question is about, if there is one. */
  event: EventDetail | null;
  known: Known;
  booking?: OwnBooking | null;
  /** Other events that everybody can see, those that fit the question first. */
  others?: EventDetail[];
  /** Every event that is coming up, for "what is on?". */
  all?: EventDetail[];
  /** The customer is not on the event's page, so each source says its name. */
  named?: boolean;
  now?: number;
}): Source[] {
  const about = event
    ? [
        ...eventSources(event, known, now),
        ...(booking ? bookingSources(booking) : []),
        ...known.entries.map(({ kind, title, body }) => ({
          title,
          text: `${kinds[kind]} from the organizer: ${body}`,
        })),
      ].map((source) =>
        named
          ? { ...source, title: `${event.title}: ${source.title}` }
          : source,
      )
    : [];
  return [
    ...about,
    ...platformRules,
    ...(all.length
      ? [
          {
            title: "Upcoming events on TixWix",
            text: all
              .map((one) =>
                [
                  `${one.title} (${one.category})`,
                  when(one.next_session),
                  one.starting_price !== null &&
                    `from ${price(one.starting_price)}`,
                  one.booking && bookings[one.booking],
                ]
                  .filter(Boolean)
                  .join(", "),
              )
              .join("\n"),
          },
        ]
      : []),
    ...others.map(inShort),
  ];
}
