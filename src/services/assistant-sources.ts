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
            `${ticket.name}: ${bdt(ticket.price_minor)}`,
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

/** Everything the assistant may answer from, in the order it is numbered. */
export const assistantSources = (
  event: EventDetail,
  known: Known,
  booking: OwnBooking | null,
  now = Date.now(),
): Source[] => [
  ...eventSources(event, known, now),
  ...(booking ? bookingSources(booking) : []),
  ...known.entries.map(({ kind, title, body }) => ({
    title,
    text: `${kinds[kind]} from the organizer: ${body}`,
  })),
  ...platformRules,
];
