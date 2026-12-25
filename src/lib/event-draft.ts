import {
  eventInput,
  type EventDetail,
  type EventInput,
  type EventStatus,
  type Visibility,
} from "@/lib/events";
import type { Seat } from "@/lib/reservations";

/** The editor's fields as the browser holds them. */
type DraftField = Exclude<keyof EventInput, "visibility">;
export type DraftValues = Record<DraftField, string> & {
  /** Only where the database can keep an event private. */
  visibility?: Visibility;
};

/** What an administrator needs to see, by section of the editor. Checked again
    by submissionSchema on the server, which has the last word. */
export const draftSections = [
  {
    title: "Basics",
    fields: {
      title: "Event title",
      description: "Description",
      category: "Category",
    },
  },
  {
    title: "When and where",
    fields: {
      venue_name: "Venue name",
      address: "Venue address",
      city: "City",
      starts_at: "Start",
      ends_at: "End",
    },
  },
  {
    title: "Tickets",
    fields: {
      ticket_name: "Ticket category",
      price: "Price",
      capacity: "Capacity",
    },
  },
] as const satisfies {
  title: string;
  fields: Partial<Record<DraftField, string>>;
}[];

/** `first` is the visibility that a new event starts with, where it has one. */
export const draftValues = (
  event?: EventDetail,
  first?: Visibility,
): DraftValues => {
  const input = event && eventInput(event);
  const visibility = event ? event.visibility : first;
  return {
    ...(Object.fromEntries(
      draftSections.flatMap(({ fields }) =>
        Object.keys(fields).map((name) => [
          name,
          String(input?.[name as DraftField] ?? ""),
        ]),
      ),
    ) as Record<DraftField, string>),
    ...(visibility && { visibility }),
  };
};
/** What is still empty, by section. */
export const missingFields = (values: DraftValues) =>
  draftSections.map(({ title, fields }) => ({
    title,
    missing: (Object.entries(fields) as [DraftField, string][])
      .filter(([name]) => !values[name].trim())
      .map(([name, label]) => ({ name, label })),
  }));

const nothing: EventDetail = {
  id: "draft",
  host_id: "",
  slug: "",
  title: "",
  description: "",
  category: "",
  organizer_name: "",
  status: "draft",
  version: 0,
  created_at: "",
  updated_at: "",
  venue: null,
  sessions: [],
  tickets: [],
  poster: null,
  next_session: null,
  starting_price: null,
};
const dhaka = (local: string) => {
  const time = Date.parse(`${local}+06:00`);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
/** The event as the public card would show it, with what is typed now. The
    editor changes the first session and the first ticket category; an event
    may have more of each, and those stay as they are. */
export function previewEvent(
  event: EventDetail | undefined,
  values: DraftValues,
  now: number,
): EventDetail {
  const base = event ?? nothing;
  const price = values.price.trim() === "" ? null : Number(values.price);
  const sessions = [
    {
      ...base.sessions[0],
      id: base.sessions[0]?.id ?? "session",
      starts_at: dhaka(values.starts_at),
      ends_at: dhaka(values.ends_at),
    },
    ...base.sessions.slice(1),
  ];
  const tickets = [
    {
      id: base.tickets[0]?.id ?? "ticket",
      name: values.ticket_name,
      price_minor:
        price === null || !Number.isFinite(price)
          ? null
          : Math.round(price * 100),
      capacity: Number(values.capacity) || null,
    },
    ...base.tickets.slice(1),
  ];
  const starts = sessions
    .filter(
      (session) =>
        session.starts_at &&
        !session.canceled_at &&
        Date.parse(session.ends_at ?? session.starts_at) > now,
    )
    .map((session) => session.starts_at!)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  const prices = tickets
    .map(({ price_minor }) => price_minor)
    .filter((minor) => minor !== null);
  return {
    ...base,
    title: values.title,
    description: values.description,
    category: values.category || "other",
    ...(values.visibility && { visibility: values.visibility }),
    venue: {
      name: values.venue_name,
      address: values.address,
      city: values.city,
    },
    sessions,
    tickets,
    next_session: starts[0] ?? sessions[0].starts_at,
    starting_price: prices.length ? Math.min(...prices) : null,
  };
}

/** The numbers of seats that one ticket category may have for now. */
export const seatingLimits = { rows: 8, columns: 12 };
/** The seats that a layout would make, named as assign_seating names them. */
export const draftSeats = (
  rows: number,
  columns: number,
  category: string,
): Seat[] =>
  Array.from({ length: rows * columns }, (_, index) => {
    const row = Math.floor(index / columns);
    const letter = String.fromCharCode(65 + row);
    const number = (index % columns) + 1;
    return {
      id: `${letter}${number}`,
      category_id: category,
      section: "Main",
      row_label: letter,
      row_index: row,
      seat_number: number,
      columns,
      label: `${letter}${number}`,
      available: true,
    };
  });
/** Rows and seats per row of seats that exist already. */
export const layoutOf = (seats: Seat[]) =>
  seats.length
    ? {
        rows: Math.max(...seats.map(({ row_index }) => row_index)) + 1,
        columns: Math.max(...seats.map(({ columns }) => columns)),
      }
    : null;

/** The host dashboard's groups, by what the host has to do. */
export const hostGroups: {
  status: EventStatus;
  title: string;
  about: string;
}[] = [
  {
    status: "changes_requested",
    title: "Changes requested",
    about:
      "An administrator asked for corrections. Make them and submit again.",
  },
  {
    status: "draft",
    title: "Drafts",
    about: "Only you can see these. Finish one and submit it for review.",
  },
  {
    status: "pending_review",
    title: "In review",
    about: "Nothing to do. You cannot edit an event while it is reviewed.",
  },
  {
    status: "published",
    title: "Live",
    about: "On the public site.",
  },
];
const day = 86_400_000;
/** The one thing to do next with an event, and where. */
export function nextStep(event: EventDetail, now: number) {
  const page = `/host/events/${event.id}`;
  if (event.status === "changes_requested")
    return { label: "Make the changes", href: page };
  if (event.status === "draft") {
    const left = missingFields(draftValues(event)).flatMap((s) => s.missing);
    return {
      label: left.length ? "Continue the draft" : "Review and submit",
      href: page,
    };
  }
  if (event.status === "pending_review")
    return { label: "View submission", href: page };
  const soon = event.next_session && Date.parse(event.next_session) - now < day;
  return soon
    ? { label: "Check in tickets", href: `/check-in?event=${event.id}` }
    : { label: "Manage event", href: page };
}
