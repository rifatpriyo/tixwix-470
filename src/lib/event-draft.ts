import {
  eventInput,
  knowsLists,
  saleState,
  type EventDetail,
  type EventInput,
  type EventStatus,
  type Visibility,
} from "@/lib/events";
import type { Seat } from "@/lib/reservations";

/** The editor's fields as the browser holds them. */
type DraftField = Exclude<
  keyof EventInput,
  "visibility" | "hall" | "customer_limit" | "sessions" | "tickets"
>;
/** `id` is empty for a row that is not saved yet. `key` never changes. */
type Row<Field extends string> = Record<Field | "id" | "key", string>;
export type SessionRow = Row<"starts_at" | "ends_at">;
export type TicketRow = Row<
  "name" | "price" | "capacity" | "sale_starts_at" | "sale_ends_at"
>;
export type DraftValues = Record<DraftField, string> & {
  /** Only where the database can keep an event private. */
  visibility?: Visibility;
  /** Only where the database keeps lists. Then the times and the ticket above
      are not used. */
  hall?: string;
  customer_limit?: string;
  sessions?: SessionRow[];
  tickets?: TicketRow[];
};
/** The most of each in one event. The database counts them too. */
export const rowLimits = { sessions: 20, tickets: 8 };
export const sessionRow = (key: string): SessionRow => ({
  key,
  id: "",
  starts_at: "",
  ends_at: "",
});
export const ticketRow = (key: string): TicketRow => ({
  key,
  id: "",
  name: "",
  price: "",
  capacity: "",
  sale_starts_at: "",
  sale_ends_at: "",
});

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

/** `first` is the visibility that a new event starts with, where it has one, and
    `lists` says whether the database keeps several showtimes and tickets. */
export const draftValues = (
  event?: EventDetail,
  first?: Visibility,
  lists = !!event && knowsLists(event),
): DraftValues => {
  const input = event && eventInput(event);
  /** Everything as text, as the fields have it. */
  const typed = <T extends { id: string }>(blank: T, row: object) =>
    ({
      ...blank,
      ...Object.fromEntries(
        Object.entries(row).map(([name, value]) => [name, String(value ?? "")]),
      ),
    }) as T;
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
    ...(lists && {
      hall: input?.hall ?? "",
      customer_limit: String(input?.customer_limit ?? ""),
      sessions: input?.sessions?.map((row) =>
        typed(sessionRow(row.id!), row),
      ) ?? [sessionRow("first")],
      tickets: input?.tickets?.map((row) => typed(ticketRow(row.id!), row)) ?? [
        ticketRow("first"),
      ],
    }),
  };
};
/** One field of a row, as it is called in the form and in an error. */
export const rowField = (list: "sessions" | "tickets", n: number, name = "") =>
  `${list}.${n}.${name}`;
/** What a form holds, put into the values it was drawn from. */
export function typedValues(
  values: DraftValues,
  form: Iterable<[string, unknown]>,
): DraftValues {
  const next = { ...values } as Record<string, unknown>;
  for (const [name, value] of form) {
    const [list, n, field] = name.split(".");
    if (!field) {
      next[name] = value;
      continue;
    }
    const rows = next[list] as Record<string, unknown>[] | undefined;
    if (rows?.[Number(n)])
      next[list] = rows.with(Number(n), {
        ...rows[Number(n)],
        [field]: value,
      });
  }
  return next as DraftValues;
}
/** What was saved, with the keys of the rows on screen, when the fields already
    show just that. New rows have an id by then. Null when something differs. */
export function sameFields(
  saved: DraftValues,
  shown: DraftValues,
): DraftValues | null {
  const alike = <T extends Row<string>>(rows?: T[], old?: T[]) =>
    rows?.map((row, n) => ({ ...row, key: old?.[n]?.key ?? row.key }));
  const next = {
    ...saved,
    ...(saved.sessions && { sessions: alike(saved.sessions, shown.sessions) }),
    ...(saved.tickets && { tickets: alike(saved.tickets, shown.tickets) }),
  };
  const fields = ({ sessions, tickets, ...rest }: DraftValues) => {
    const { starts_at, ends_at, ticket_name, price, capacity, ...plain } = rest;
    const row = { starts_at, ends_at, ticket_name, price, capacity };
    const bare = (rows: { id: string }[]) =>
      rows.map((one) => ({ ...one, id: "" }));
    return JSON.stringify([
      Object.entries(plain).sort(),
      sessions && tickets ? [bare(sessions), bare(tickets)] : row,
    ]);
  };
  return fields(next) === fields(shown) ? next : null;
}
/** True for a ticket type whose name and price the seating editor changes. The
    first one stays with the event editor, as it was before there were lists. */
export const pricedInHall = (event: EventDetail | undefined, id: string) =>
  !!event?.tickets.some(
    (ticket, n) => n > 0 && ticket.id === id && ticket.kind === "numbered",
  );
/** The values as they are sent: the seating editor may have saved since they
    were typed, and it decides about its own ticket types. */
export function sentValues(
  values: DraftValues,
  event?: EventDetail,
): DraftValues {
  const { sessions, tickets } = values;
  if (!sessions || !tickets) return values;
  const saved = draftValues(event).tickets ?? [];
  const known = (id: string) => saved.find((row) => row.id === id);
  const numbered = (id: string) =>
    event?.tickets.some((t) => t.id === id && t.kind === "numbered");
  const rows = tickets
    .filter(({ id }) => !id || known(id))
    .map((row) => {
      if (!pricedInHall(event, row.id)) return row;
      const { name, price, capacity } = known(row.id)!;
      return { ...row, name, price, capacity };
    })
    .concat(
      saved.filter(
        ({ id }) => numbered(id) && !tickets.some((row) => row.id === id),
      ),
    );
  return {
    ...values,
    starts_at: sessions[0]?.starts_at ?? "",
    ends_at: sessions[0]?.ends_at ?? "",
    ticket_name: rows[0]?.name ?? "",
    price: rows[0]?.price ?? "",
    capacity: rows[0]?.capacity ?? "",
    tickets: rows,
  };
}
/** What is still empty, by section. */
export const missingFields = (values: DraftValues) =>
  draftSections.map(({ title, fields }) => ({
    title,
    missing: (Object.entries(fields) as [DraftField, string][]).flatMap(
      ([name, label]) => missing(values, name, label),
    ),
  }));
/** The fields of a row and what they are called when there is one row. */
const inRows = {
  starts_at: ["sessions", "starts_at", "showtime"],
  ends_at: ["sessions", "ends_at", "showtime"],
  ticket_name: ["tickets", "name", "ticket type"],
  price: ["tickets", "price", "ticket type"],
  capacity: ["tickets", "capacity", "ticket type"],
} as const;
function missing(values: DraftValues, name: DraftField, label: string) {
  const [list, field, what] = inRows[name as keyof typeof inRows] ?? [];
  const rows = list && (values[list] as Record<string, string>[] | undefined);
  if (!rows)
    return values[name].trim() ? [] : [{ name: name as string, label }];
  return rows.flatMap((row, n) =>
    row[field].trim()
      ? []
      : [
          {
            name: rowField(list, n, field),
            label:
              rows.length === 1
                ? label
                : field === "name"
                  ? `Name of ${what} ${n + 1}`
                  : `${label} of ${what} ${n + 1}`,
          },
        ],
  );
}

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
  const minor = (text: string) => {
    const price = text.trim() === "" ? null : Number(text);
    return price === null || !Number.isFinite(price)
      ? null
      : Math.round(price * 100);
  };
  const sessions = values.sessions?.map((row) => ({
    ...base.sessions.find(({ id }) => id === row.id),
    id: row.id || row.key,
    starts_at: dhaka(row.starts_at),
    ends_at: dhaka(row.ends_at),
  })) ?? [
    {
      ...base.sessions[0],
      id: base.sessions[0]?.id ?? "session",
      starts_at: dhaka(values.starts_at),
      ends_at: dhaka(values.ends_at),
    },
    ...base.sessions.slice(1),
  ];
  const tickets = values.tickets?.map((row) => ({
    ...base.tickets.find(({ id }) => id === row.id),
    id: row.id || row.key,
    name: row.name,
    price_minor: minor(row.price),
    capacity: Number(row.capacity) || null,
    sale_starts_at: dhaka(row.sale_starts_at),
    sale_ends_at: dhaka(row.sale_ends_at),
  })) ?? [
    {
      id: base.tickets[0]?.id ?? "ticket",
      name: values.ticket_name,
      price_minor: minor(values.price),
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
    .filter((ticket) => saleState(ticket, now) !== "ended")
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
      ...(values.hall !== undefined && { hall: values.hall }),
    },
    sessions,
    tickets,
    next_session: starts[0] ?? sessions[0]?.starts_at ?? null,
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
