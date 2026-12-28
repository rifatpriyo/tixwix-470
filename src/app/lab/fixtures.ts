import type { Ticket } from "@/lib/checkout";
import { givenTickets, type MyBooking, type MyEntry } from "@/lib/my-tickets";
import type { Transfer } from "@/lib/transfers";
import type { HostApplication, Review } from "@/lib/domain";
import { dateRange, sessionToShow } from "@/lib/catalogue";
import {
  saleState,
  type CatalogueFilters,
  type EventDetail,
  type EventReview,
  type EventStatus,
} from "@/lib/events";
import type {
  BookingCare,
  EventOperations,
  Notice,
  RefundPolicy,
  ReviewQueues,
  WaitlistEntry,
} from "@/lib/post-purchase";
import type {
  AdmissionEvent,
  PromoCampaign,
  ReconciliationEntry,
} from "@/lib/checkout";
import type { HostGroup } from "@/services/host-home";
import type { Inventory, Reservation, Seat } from "@/lib/reservations";
import {
  section,
  seatsOf,
  templates,
  type PlannedSection,
  type SeatingLayout,
} from "@/lib/seating";
import { roomFor } from "@/lib/hall/kinds";

/** Every fixture id starts with "1ab", so the poster rewrite in next.config.ts
    can tell lab events from real ones. */
export const labId = (kind: number, index: number) =>
  `1ab${kind.toString(16).padStart(5, "0")}-0000-4000-8000-${String(index).padStart(12, "0")}`;
const hour = 3_600_000;
const day = 24 * hour;
/** Midnight in Dhaka today, so dates stay believable whenever the lab opens. */
const today = () => Math.floor((Date.now() + 6 * hour) / day) * day - 6 * hour;
const at = (days: number, hours: number) =>
  new Date(today() + days * day + hours * hour).toISOString();

type Layout = [rows: number, columns: number, taken: "some" | "all"] | null;
type Spec = {
  title: string;
  category: EventDetail["category"];
  venue: [name: string, address: string, city: string];
  organizer: string;
  description: string;
  sessions: [days: number, hours: number, length: number, canceled?: true][];
  tickets: [name: string, taka: number, capacity: number][];
  layout: Layout;
  poster?: false;
};
const specs: Spec[] = [
  {
    title: "Monsoon Static",
    category: "concert",
    venue: ["Acoustic Hall", "12 Dhanmondi Road", "Dhaka"],
    organizer: "Rooftop Sessions",
    description:
      "Four bands, one night, and a set built around the sound of rain on tin roofs.\n\nDoors open an hour before the first set. Seats are numbered in the hall; the floor is standing.",
    sessions: [
      [2, 19, 3],
      [3, 19, 3],
      [4, 19, 3, true],
    ],
    tickets: [
      ["Hall seat", 1200, 96],
      ["Standing floor", 600, 150],
    ],
    layout: [8, 12, "some"],
  },
  {
    title: "মেঘের পরে রোদ",
    category: "concert",
    venue: ["ছায়ানট মিলনায়তন", "ধানমন্ডি", "ঢাকা"],
    organizer: "সুরের ধারা",
    description:
      "বর্ষার গান ও কবিতার এক সন্ধ্যা। পুরোনো সুর, নতুন কণ্ঠ।\n\nঅনুষ্ঠান শুরুর এক ঘণ্টা আগে গেট খুলবে।",
    sessions: [[5, 18.5, 2.5]],
    tickets: [["সাধারণ আসন", 500, 24]],
    layout: [4, 6, "some"],
  },
  {
    title: "The Last Ferry to Barishal",
    category: "movie",
    venue: ["Riverside Cinema", "Sadarghat Terminal Road", "Dhaka"],
    organizer: "Riverside Cinema",
    description:
      "A quiet thriller set over one night crossing. In Bangla with English subtitles.",
    sessions: [
      [0, 21, 2],
      [1, 18, 2],
      [1, 21, 2],
    ],
    tickets: [["Standard", 450, 96]],
    layout: [8, 12, "some"],
  },
  {
    title: "Nobody Laughs in Mirpur",
    category: "comedy",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    organizer: "Open Mic Dhaka",
    description:
      "Six stand-ups try new material. Some of it will work. Ages 16 and over.",
    sessions: [[1, 20, 2]],
    tickets: [["Seat", 350, 24]],
    layout: [4, 6, "all"],
  },
  {
    title: "Friday Night Five-a-Side Final",
    category: "sports",
    venue: ["Northside Turf", "Sector 7, Uttara", "Dhaka"],
    organizer: "Northside League",
    description: "Eight teams, one trophy, and a very short pitch.",
    sessions: [[4, 17, 4]],
    tickets: [
      ["Stand", 200, 400],
      ["Pitch side", 500, 40],
    ],
    layout: null,
  },
  {
    title: "Clay, Ink and Tea: a weekend makers’ fair",
    category: "other",
    venue: ["Old Mill Yard", "Zindabazar", "Sylhet"],
    organizer: "Makers of Sylhet",
    description:
      "Forty stalls, two workshops, and tea from the hills behind the yard.",
    sessions: [
      [9, 10, 9],
      [10, 10, 9],
    ],
    tickets: [["Day entry", 0, 800]],
    layout: null,
    poster: false,
  },
  {
    title: "রাত বারোটার নাটক",
    category: "other",
    venue: ["মহিলা সমিতি মঞ্চ", "নাটক সরণি, বেইলি রোড", "ঢাকা"],
    organizer: "মঞ্চকথা",
    description: "এক রাতের গল্প, তিনটি চরিত্র, একটি বন্ধ দরজা।",
    sessions: [
      [6, 19, 1.5],
      [7, 19, 1.5],
    ],
    tickets: [["আসন", 300, 48]],
    layout: [4, 12, "some"],
  },
  {
    title: "Bassline Warehouse",
    category: "concert",
    venue: ["Dock 4", "Agrabad Commercial Area", "Chattogram"],
    organizer: "Low End Theory CTG",
    description: "Drum and bass until late. Standing only.",
    sessions: [[8, 22, 5]],
    tickets: [
      ["Early entry", 800, 100],
      ["General admission", 1000, 300],
    ],
    layout: null,
  },
  {
    title: "Paper Lantern Planet",
    category: "movie",
    venue: ["Riverside Cinema", "Sadarghat Terminal Road", "Dhaka"],
    organizer: "Riverside Cinema",
    description: "Hand-drawn animation for ages six and up. 84 minutes.",
    sessions: [
      [2, 11, 1.5],
      [2, 15, 1.5],
    ],
    tickets: [["Standard", 350, 96]],
    layout: [8, 12, "some"],
  },
  {
    title: "Two Mics, One Rickshaw",
    category: "comedy",
    venue: ["Basement 27", "Road 11, Banani", "Dhaka"],
    organizer: "Open Mic Dhaka",
    description: "An improvised double act. You supply the destination.",
    sessions: [[12, 20, 1.5]],
    tickets: [["Seat", 400, 24]],
    layout: [4, 6, "some"],
  },
  {
    title: "Hill Tracts Trail Run 25K",
    category: "sports",
    venue: ["Start Line, Lakeside Field", "Rangamati Sadar", "Rangamati"],
    organizer: "Trail Runners BD",
    description: "A marked course with four water points and one long climb.",
    sessions: [[20, 6, 6]],
    tickets: [["Runner", 1500, 250]],
    layout: null,
  },
  {
    title: "Strings After Dark",
    category: "concert",
    venue: ["Acoustic Hall", "12 Dhanmondi Road", "Dhaka"],
    organizer: "Rooftop Sessions",
    description: "A string quartet plays by lamplight for ninety minutes.",
    sessions: [[15, 20, 1.5]],
    tickets: [["Hall seat", 1500, 96]],
    layout: [8, 12, "some"],
  },
  {
    title:
      "Boundary Rope: a cricket documentary with live commentary and questions",
    category: "movie",
    venue: ["Campus Auditorium", "Mohakhali", "Dhaka"],
    organizer: "Film Society",
    description: "A long title, kept here to test how cards wrap.",
    sessions: [[11, 17, 2]],
    tickets: [["Seat", 150, 48]],
    layout: [4, 12, "some"],
  },
  {
    title: "Kite Day",
    category: "other",
    venue: ["Riverbank Field", "Keraniganj", "Dhaka"],
    organizer: "Old Town Kite Club",
    description: "Bring a kite or build one on the day.",
    sessions: [[25, 9, 8]],
    tickets: [["Entry", 100, 1000]],
    layout: null,
  },
];

export const labEvents = (): EventDetail[] =>
  specs.map((spec, index) => {
    const sessions = spec.sessions.map(
      ([days, hours, length, canceled], n) => ({
        id: labId(2, index * 10 + n),
        starts_at: at(days, hours),
        ends_at: at(days, hours + length),
        canceled_at: canceled ? at(-1, 12) : null,
      }),
    );
    const tickets = spec.tickets.map(([name, taka, capacity], n) => ({
      id: labId(3, index * 10 + n),
      name,
      price_minor: taka * 100,
      capacity,
    }));
    return {
      id: labId(1, index),
      host_id: labId(9, 0),
      slug: `lab-${index}`,
      title: spec.title,
      description: spec.description,
      category: spec.category,
      organizer_name: spec.organizer,
      status: "published",
      version: 1,
      created_at: at(-20, 10),
      updated_at: at(-10, 10),
      venue: {
        name: spec.venue[0],
        address: spec.venue[1],
        city: spec.venue[2],
      },
      sessions,
      tickets,
      poster: spec.poster === false ? null : `lab/${index}.svg`,
      next_session: sessions[0].starts_at,
      starting_price: Math.min(...tickets.map((t) => t.price_minor)),
    };
  });
/** Named events for screens that need a particular shape. */
export const labSlug = {
  large: "lab-0",
  small: "lab-1",
  soldOut: "lab-3",
  general: "lab-4",
  noPoster: "lab-5",
};
export const labEvent = (slug: string) =>
  labEvents().find((event) => event.slug === slug);

function seats([rows, columns, taken]: NonNullable<Layout>, category: string) {
  return Array.from({ length: rows * columns }, (_, index): Seat => {
    const row = Math.floor(index / columns);
    const number = (index % columns) + 1;
    const letter = String.fromCharCode(65 + row);
    return {
      id: labId(4, index),
      category_id: category,
      section: "Main",
      row_label: letter,
      row_index: row,
      seat_number: number,
      columns,
      label: `${letter}${number}`,
      // A fixed pattern, so screenshots can be compared.
      available: taken === "some" && (index * 7 + row * 3) % 11 > 2,
    };
  });
}
export function labInventory(
  session: string,
  /** Seats that somebody else took a moment ago, by id or by label. */
  gone: string[] = [],
): Inventory | null {
  const taken = (seat: Seat) =>
    gone.includes(seat.id) || gone.includes(seat.label);
  for (const event of [labSales(), labSales(true), labSalesHall()])
    if (event.sessions.some(({ id }) => id === session))
      return salesInventory(
        event,
        session,
        event.slug === "lab-sales-hall" ? labSections("theatre") : undefined,
      );
  // labManySessions and labClosed give the first event sessions of their own.
  const from = (kind: number) => session.startsWith(labId(kind, 0).slice(0, 8));
  const grand = (Object.keys(labPlans) as (keyof typeof labPlans)[]).find(
    (kind) => labGrand(kind).sessions.some(({ id }) => id === session),
  );
  if (grand) {
    const { seats, ...hall } = labSections(grand);
    return {
      session_id: session,
      server_now: new Date().toISOString(),
      eligible: true,
      canceled: false,
      preview: grand === "stands" ? "sports" : "auditorium",
      ...hall,
      seats: seats.map((seat) =>
        taken(seat) ? { ...seat, available: false } : seat,
      ),
    };
  }
  const over = from(11);
  const index =
    from(10) || over
      ? 0
      : labEvents().findIndex((event) =>
          event.sessions.some((s) => s.id === session),
        );
  if (index < 0) return null;
  const event = labEvents()[index];
  const { layout } = specs[index];
  const canceled = !!event.sessions.find((s) => s.id === session)?.canceled_at;
  return {
    session_id: session,
    server_now: new Date().toISOString(),
    eligible: !canceled && !over,
    canceled,
    preview: layout ? "concert-hall-v1" : null,
    seats: layout
      ? seats(layout, event.tickets[0].id).map((seat) =>
          taken(seat) ? { ...seat, available: false } : seat,
        )
      : [],
    categories: event.tickets.map((ticket, n) => {
      const numbered = !!layout && n === 0;
      return {
        id: ticket.id,
        name: ticket.name,
        price_minor: ticket.price_minor ?? 0,
        kind: numbered ? "numbered" : "general_admission",
        remaining: numbered ? null : Math.floor((ticket.capacity ?? 0) * 0.3),
      };
    }),
  };
}

/** A choice as the event page saves it, for the first event. */
export function labSelection(...labels: string[]) {
  const [event] = labEvents();
  const session = event.sessions[0].id;
  return {
    event: event.id,
    selection: {
      session_id: session,
      seat_ids: labInventory(session)!
        .seats.filter((seat) => labels.includes(seat.label))
        .map((seat) => seat.id),
      general_admission: [],
    },
  };
}

/** Past, canceled and open sessions, several in one day. */
export const labManySessions = (event: EventDetail): EventDetail => {
  const times = [-1, 0, 1, 2, 3, 4, 5, 8, 9].flatMap((days) =>
    [15, 18.5, 21.25].map((hours): [number, number] => [days, hours]),
  );
  return {
    ...event,
    sessions: times.map(([days, hours], n) => ({
      // The first ids are ones labInventory knows.
      id: event.sessions[n]?.id ?? labId(10, n),
      starts_at: at(days, hours),
      ends_at: at(days, hours + 2),
      canceled_at: n % 7 === 5 ? at(-1, 12) : null,
    })),
  };
};
export const labClosed = (event: EventDetail): EventDetail => ({
  ...event,
  next_session: null,
  sessions: event.sessions.map((session, n) => ({
    ...session,
    id: labId(11, n),
    starts_at: at(n - 3, 19),
    ends_at: at(n - 3, 22),
    canceled_at: n === 1 ? at(-4, 12) : null,
  })),
});
/** Halls with sections: the 400 seat theatre that hosts can start from, the
    largest hall there can be, with 600 seats, and a stadium. */
export const labPlans = {
  theatre: {
    prices: [
      ["Stalls seat", 1200],
      ["Balcony seat", 700],
    ],
    sections: templates.find(({ key }) => key === "theatre")!.sections,
  },
  full: {
    prices: [
      ["Centre seat", 1500],
      ["Side seat", 1000],
      ["Balcony seat", 600],
    ],
    sections: [
      section("Left", 9, 12, { price: 1, aisles: [] }),
      section("Centre", 16, 14, {
        beside: true,
        aisles: [],
        accessible: ["A1", "A2", "A13", "A14"],
        blocked: ["P6", "P7", "P8", "P9"],
      }),
      section("Right", 9, 12, { price: 1, beside: true, aisles: [] }),
      section("Balcony", 5, 32, {
        price: 2,
        level: "balcony",
        aisles: [8, 24],
      }),
    ],
  },
  /** Two stands that face each other across a pitch. */
  stands: {
    prices: [
      ["West stand", 900],
      ["East stand", 600],
    ],
    sections: [
      section("West A", 10, 15, { aisles: [] }),
      section("West B", 10, 15, { beside: true, aisles: [] }),
      section("East A", 10, 15, { price: 1, aisles: [] }),
      section("East B", 10, 15, { price: 1, beside: true, aisles: [] }),
    ],
  },
} satisfies Record<
  string,
  { prices: [string, number][]; sections: PlannedSection[] }
>;
export function labSections(kind: keyof typeof labPlans) {
  const { prices, sections } = labPlans[kind];
  const categories = prices.map(([name, taka], n) => ({
    id: labId(3, 910 + n),
    name,
    price_minor: taka * 100,
    kind: "numbered" as const,
    remaining: null,
  }));
  const hall = seatsOf({
    prices: categories.map(({ id, name }) => ({ id, name, price: "" })),
    sections,
  });
  return {
    categories,
    sections: hall.sections,
    seats: hall.seats.map((seat, index) => ({
      ...seat,
      id: labId(4, index),
      available: seat.available && (index * 7 + seat.row_index * 3) % 11 > 2,
    })),
  };
}
/** An event in one of those halls. It is not among labEvents, because hosts and
    visitors in the other screens have enough to look at. */
export function labGrand(kind: keyof typeof labPlans): EventDetail {
  const index = Object.keys(labPlans).indexOf(kind);
  const { categories, seats } = labSections(kind);
  const sessions = [3, 4].map((days, n) => ({
    id: labId(12, index * 10 + n),
    starts_at: at(days, 19),
    ends_at: at(days, 21),
    canceled_at: null,
  }));
  return {
    ...labEvents()[5],
    id: labId(1, 80 + index),
    slug: `lab-${kind}`,
    title: "The Last Ferry",
    description:
      "A play in two acts about one night on a river crossing, with live music from the wings.",
    category: "other",
    organizer_name: "Ghat Theatre",
    venue: { name: "Meghna Hall", address: "Shahbagh", city: "Dhaka" },
    ...(kind === "stands" && {
      title: "Riverside Cup Final",
      description: "The last match of the season, under the lights.",
      category: "sports" as const,
      organizer_name: "Riverside League",
      venue: { name: "Riverside Stadium", address: "Mirpur", city: "Dhaka" },
    }),
    sessions,
    tickets: categories.map(({ id, name, price_minor }) => ({
      id,
      name,
      price_minor,
      capacity: seats.filter((s) => s.category_id === id && !s.blocked).length,
    })),
    poster: null,
    next_session: sessions[0].starts_at,
    starting_price: Math.min(...categories.map((c) => c.price_minor)),
  };
}
/** Two showtimes and ticket types in every state of their sale, for somebody who
    can have four. With `over`, no sale is left. It has no numbered seats. */
export function labSales(over = false): EventDetail {
  const event = labEvents()[4];
  const kind = "general_admission" as const;
  return {
    ...event,
    id: labId(1, 90 + Number(over)),
    slug: over ? "lab-sales-over" : "lab-sales",
    title: "Courtyard Songs",
    venue: { ...event.venue!, hall: "Hall 2" },
    customer_limit: 4,
    sessions: [6, 7].map((days, n) => ({
      id: labId(13, 10 * Number(over) + n),
      starts_at: at(days, 19),
      ends_at: at(days, 21),
      canceled_at: null,
    })),
    tickets: [
      {
        id: labId(3, 930),
        name: "Early bird",
        price_minor: 30000,
        capacity: 40,
        kind,
        sale_ends_at: at(-1, 20),
      },
      {
        id: labId(3, 931),
        name: "Regular",
        price_minor: 50000,
        capacity: 200,
        kind,
        sale_ends_at: at(over ? -1 : 5, 22),
      },
      {
        id: labId(3, 932),
        name: "Late entry",
        price_minor: 60000,
        capacity: 50,
        kind,
        ...(over
          ? { sale_ends_at: at(-1, 23) }
          : { sale_starts_at: at(5, 22) }),
      },
    ],
    poster: null,
    next_session: at(6, 19),
    starting_price: over ? null : 50000,
  };
}
/** 400 seats, of which those on the balcony are not on sale any more. */
export function labSalesHall(): EventDetail {
  const event = labGrand("theatre");
  return {
    ...event,
    id: labId(1, 92),
    slug: "lab-sales-hall",
    customer_limit: 3,
    sessions: event.sessions.map((session, n) => ({
      ...session,
      id: labId(13, 20 + n),
    })),
    tickets: event.tickets.map((ticket, n) => ({
      ...ticket,
      kind: "numbered",
      ...(n && { sale_ends_at: at(-1, 20) }),
    })),
    starting_price: event.tickets[0].price_minor,
  };
}
/** What the host of labSales has in the editor: a canceled showtime as well, and
    seats with numbers beside the other tickets. */
export function labLists(): EventDetail {
  const event = labSales();
  return {
    ...event,
    status: "draft",
    visibility: "public",
    sessions: [
      ...event.sessions,
      {
        id: labId(13, 5),
        starts_at: at(8, 19),
        ends_at: at(8, 21),
        canceled_at: at(-1, 12),
      },
    ],
    tickets: [
      ...event.tickets.slice(0, 2),
      {
        id: labId(3, 933),
        name: "Seat by the stage",
        price_minor: 90000,
        capacity: 24,
        kind: "numbered",
      },
    ],
  };
}
function salesInventory(
  event: EventDetail,
  session: string,
  hall?: ReturnType<typeof labSections>,
): Inventory {
  const now = Date.now();
  const open = (id: string) =>
    saleState(
      event.tickets.find((t) => t.id === id)!,
      now,
    ) === "open";
  return {
    session_id: session,
    server_now: new Date(now).toISOString(),
    eligible: true,
    canceled: false,
    preview: hall ? "auditorium" : null,
    ...(hall && { sections: hall.sections }),
    seats: (hall?.seats ?? []).map((seat) => ({
      ...seat,
      available: seat.available && open(seat.category_id),
    })),
    categories: event.tickets.map(
      ({ id, name, price_minor, kind, capacity, ...times }) => ({
        id,
        name,
        price_minor: price_minor!,
        kind: kind!,
        remaining:
          kind === "numbered" ? null : open(id) ? Math.floor(capacity! / 4) : 0,
        ...times,
      }),
    ),
  };
}
/** What the database would say about the hall of an event. */
export function labLayout(
  event: EventDetail,
  sections: PlannedSection[],
  locked = false,
): SeatingLayout {
  return {
    event_id: event.id,
    version: event.version,
    room: null,
    preview: roomFor(event.category),
    locked,
    categories: event.tickets.map((ticket, index) => ({
      ...ticket,
      kind: sections.some(({ price }) => price === index)
        ? "numbered"
        : "general_admission",
    })),
    sections: sections.map(({ price, ...one }) => ({
      ...one,
      category_id: event.tickets[price].id,
    })),
  };
}
/** A hall of any size for the 3D lab. The back half costs less, so that two seat
    colours show. */
export function labHall(rows: number, columns: number) {
  const front = labId(3, 900);
  const rear = labId(3, 901);
  return {
    seats: seats([rows, columns, "some"], front).map((seat) =>
      rows > 6 && seat.row_index >= rows / 2
        ? { ...seat, category_id: rear }
        : seat,
    ),
    categories: [
      { id: front, name: "Front", price_minor: 120000 },
      { id: rear, name: "Rear", price_minor: 80000 },
    ]
      .slice(0, rows > 6 ? 2 : 1)
      .map((category) => ({
        ...category,
        kind: "numbered" as const,
        remaining: null,
      })),
  };
}
/** The poster route draws this one plain white. */
export const labWhitePoster = labId(1, 99);
export const labSeated = (events = labEvents()) =>
  events.filter((_, index) => specs[index]?.layout).map((event) => event.id);
/** What browse_events does, for the lab's own events. */
export function labCatalogue(filters: CatalogueFilters) {
  const { q, category, location, min, max, available, sort, page } = filters;
  const range = dateRange(filters);
  const day = (time: string) =>
    new Date(Date.parse(time) + 6 * hour).toISOString().slice(0, 10);
  const found = labEvents()
    .map((event, index) => ({
      ...event,
      booking:
        specs[index].layout?.[2] === "all"
          ? ("sold_out" as const)
          : ("open" as const),
      // Later fixtures count as newer.
      added: index,
    }))
    .filter((event) => {
      const start = sessionToShow(event, range);
      return (
        event.title.toLowerCase().includes(q.toLowerCase()) &&
        (!category || event.category === category) &&
        event.venue!.city.toLowerCase().includes(location.toLowerCase()) &&
        (!range ||
          (!!start && day(start) >= range.from && day(start) <= range.to)) &&
        event.tickets.some(
          ({ price_minor: price }) =>
            price! >= (min ?? 0) * 100 && price! <= (max ?? Infinity) * 100,
        ) &&
        (!available || event.booking === "open")
      );
    })
    .sort(
      (a, b) =>
        (sort === "price" ? a.starting_price! - b.starting_price! : 0) ||
        (sort === "newest" ? b.added - a.added : 0) ||
        Date.parse(a.next_session!) - Date.parse(b.next_session!),
    );
  return {
    events: found.slice((page - 1) * 12, page * 12),
    total: found.length,
    page,
    pageSize: 12,
    full_filters: true,
  };
}

const policy: RefundPolicy = {
  id: labId(5, 1),
  version: 2,
  cutoff_hours: 24,
  refund_percent: 80,
  demo_default: false,
};
export const labCheckouts = {
  pending: "to pay",
  "last-minutes": "two minutes left",
  paying: "choosing how to pay",
  failed: "payment refused",
  expired: "hold expired",
  released: "released",
  review: "payment under review",
  "session-canceled": "session canceled",
  confirmed: "paid",
};
export type LabCheckout = keyof typeof labCheckouts;
export const labBookings = () =>
  Object.fromEntries(
    (Object.keys(labCheckouts) as LabCheckout[]).map((kind) => [
      kind,
      labBooking(kind),
    ]),
  ) as Record<LabCheckout, Reservation>;
function labBooking(kind: LabCheckout): Reservation {
  const event = labEvents()[0];
  const now = Date.now();
  // The page asks again every five seconds, which sets this clock back.
  const expires = now + (kind === "last-minutes" ? 95_000 : 500_000);
  const state =
    kind === "expired" || kind === "review"
      ? "expired"
      : kind === "released"
        ? "canceled"
        : kind === "confirmed"
          ? "confirmed"
          : "pending";
  const open = state === "pending" && kind !== "session-canceled";
  const payment = {
    id: labId(6, 1),
    booking_id: labId(6, 0),
    quote_version: 1,
    provider: "demo" as const,
    method: null,
    subtotal_minor: 300_000,
    discount_minor: 25_000,
    amount_minor: 275_000,
    promo_code: "MONSOON",
    currency: "BDT" as const,
    expires_at: new Date(expires).toISOString(),
    created_at: new Date(now).toISOString(),
  };
  return {
    id: labId(6, 0),
    event_id: event.id,
    session_id: event.sessions[0].id,
    event_title: event.title,
    venue_name: event.venue!.name,
    starts_at: event.sessions[0].starts_at,
    state,
    expires_at: new Date(expires).toISOString(),
    created_at: new Date(expires - 600_000).toISOString(),
    session_canceled: kind === "session-canceled",
    confirmed_at: kind === "confirmed" ? new Date(now).toISOString() : null,
    checkout_open: open,
    subtotal_minor: 300_000,
    discount_minor: 25_000,
    total_minor: 275_000,
    currency: "BDT",
    promo_code: "MONSOON",
    quote_version: 1,
    refund_policy: policy,
    payment:
      kind === "failed"
        ? { ...payment, state: "failed", method: "card_0002" }
        : kind === "paying"
          ? { ...payment, state: "pending" }
          : kind === "confirmed"
            ? { ...payment, state: "succeeded", method: "card_4242" }
            : null,
    reconciliation:
      kind === "review"
        ? {
            reference: labId(6, 9),
            reason: "hold_expired",
            received_at: new Date(now).toISOString(),
          }
        : null,
    server_now: new Date(now).toISOString(),
    items: [
      {
        id: labId(6, 2),
        category_id: event.tickets[0].id,
        seat_id: labId(4, 40),
        label: "Main D5",
        category_name: "Hall seat",
        quantity: 1,
        unit_price_minor: 120_000,
      },
      {
        id: labId(6, 3),
        category_id: event.tickets[0].id,
        seat_id: labId(4, 41),
        label: "Main D6",
        category_name: "Hall seat",
        quantity: 1,
        unit_price_minor: 120_000,
      },
      {
        id: labId(6, 4),
        category_id: event.tickets[1].id,
        seat_id: null,
        label: "Standing floor",
        category_name: "Standing floor",
        quantity: 1,
        unit_price_minor: 60_000,
      },
    ],
  };
}

export const labTicketPages = {
  valid: "ready for the door",
  refund: "refund pending",
  uncertain: "refund under review",
  rescheduled: "new date to accept or decline",
  canceled: "canceled by the organizer",
  "canceled-sent": "canceled by the organizer, one passed on",
  "rescheduled-sent": "new date for two of them, one passed on",
  "came-back": "back from somebody else after a no to the new date",
  sent: "one waiting for an answer, one passed on",
  "sent-long": "sent to long addresses, Bangla",
  given: "given by somebody else",
  "given-one": "one, given by somebody else",
  "given-canceled": "given by somebody else, canceled by the organizer",
  started: "after the session started",
  older: "before the migration for sending them",
};
export type LabTickets = keyof typeof labTicketPages;
/** The longest address there can be before the @, and a long name after it. */
export const labAddress = `${"nusrat.jahan.of.the.monsoon.static.fan.club".padEnd(64, "x")}@a-very-long-name-for-a-mail-server.example.com`;
/** An offer of a lab ticket, as the API answers with it. */
export const labTransfer = (
  ticket: number,
  to_email: string,
  state: Transfer["state"] = "pending",
): Transfer => {
  const event = labEvents()[0];
  return {
    id: labId(14, ticket),
    role: "sender",
    state,
    created_at: at(0, 9),
    expires_at: at(2, 9),
    decided_at: state === "pending" ? null : at(0, 10),
    to_email,
    from_name: "Nadia",
    ticket_id: state === "accepted" ? null : labId(7, ticket),
    event_id: event.id,
    event_title: event.title,
    venue_name: event.venue!.name,
    starts_at: event.sessions[0].starts_at!,
    label: "Main D5",
    category_name: "Hall seat",
    is_numbered: true,
    admission_number: 1,
  };
};
/** Every way an offer can stand, for the person it was made to. Each one with
    "sent-" in front is for the person who made it. */
export const labOffers = {
  pending: "waiting for an answer",
  accepted: "accepted",
  gone: "accepted, and passed on or back since",
  declined: "declined",
  canceled: "taken back",
  expired: "ran out",
  closed: "the ticket can no longer change hands",
  long: "waiting, Bangla and long names",
};
export type LabOffer = keyof typeof labOffers;
export function labOffer(kind: LabOffer, role: Transfer["role"]): Transfer {
  const long = kind === "long";
  const state = long ? "pending" : kind === "gone" ? "accepted" : kind;
  const mine = role === "recipient";
  const event = labEvents()[1];
  // The one who has the ticket now is the recipient once it was accepted, and
  // the other of the two if it went on since.
  const has = mine
    ? kind === "accepted"
    : state !== "accepted" || kind === "gone";
  return {
    ...labTransfer(1, long ? labAddress : "arif@example.com", state),
    role,
    from_name: long ? "নুসরাত জাহান চৌধুরী" : "Nusrat Jahan",
    ticket_id: has ? labId(7, 1) : null,
    ...(long && {
      event_id: event.id,
      event_title: event.title,
      venue_name: event.venue!.name,
      label: "Standing floor",
      category_name: "Standing floor beside the stage",
      is_numbered: false,
    }),
  };
}
/** What a ticket says about sending it. */
function labSending(kind: LabTickets, index: number, status: Ticket["status"]) {
  const long = kind === "sent-long";
  const sent = long || kind === "sent";
  const refusals: Partial<Record<Ticket["status"], string>> = {
    canceled: "This ticket was canceled.",
    refund_pending: "A refund for this ticket is in progress.",
    schedule_hold: "This ticket is on hold because the date changed.",
  };
  const { id, to_email, expires_at } = labTransfer(
    index + 1,
    long ? labAddress : "arif@example.com",
  );
  return {
    refusal:
      kind === "started"
        ? "This session has started."
        : (refusals[status] ?? null),
    offer: sent && index === 2 ? { id, to_email, expires_at } : null,
    passed_to:
      status === "passed_on" || (kind === "canceled-sent" && index === 1)
        ? long
          ? labAddress
          : "rupa@example.com"
        : null,
    received_from: kind.startsWith("given") ? "Nusrat Jahan" : null,
  };
}
export function labTickets(kind: LabTickets): Ticket[] {
  const event = labEvents()[kind === "sent-long" ? 1 : 0];
  const status: Ticket["status"][] = {
    valid: ["valid", "valid", "valid"] as const,
    refund: ["valid", "refund_pending", "canceled"] as const,
    uncertain: ["valid", "refund_pending", "valid"] as const,
    rescheduled: ["schedule_hold", "schedule_hold", "schedule_hold"] as const,
    canceled: ["canceled", "canceled", "canceled"] as const,
    "canceled-sent": ["canceled", "canceled", "canceled"] as const,
    "rescheduled-sent": [
      "schedule_hold",
      "passed_on",
      "schedule_hold",
    ] as const,
    "came-back": ["canceled", "schedule_hold", "canceled"] as const,
    sent: ["valid", "passed_on", "valid"] as const,
    "sent-long": ["valid", "passed_on", "valid"] as const,
    given: ["valid", "valid", "valid"] as const,
    "given-one": ["valid"] as const,
    "given-canceled": ["canceled", "canceled"] as const,
    started: ["valid", "valid", "valid"] as const,
    older: ["valid", "valid", "valid"] as const,
  }[kind].slice();
  return (
    [
      ["Main D5", "Hall seat", true, "1A2B3C4D5E6F70818293A4B5C6D7E8F9"],
      ["Main D6", "Hall seat", true, "91F0E2D3C4B5A6978879605142332415"],
      [
        "Standing floor",
        "Standing floor",
        false,
        "C0D1E2F30415263748596A7B8C9DAEBF",
      ],
    ] as const
  )
    .slice(0, status.length)
    .map(([label, category_name, is_numbered, code], index) => ({
      id: labId(7, index + 1),
      booking_id: kind.startsWith("given") ? null : labId(6, 0),
      session_id: event.sessions[0].id,
      event_title: event.title,
      venue_name: event.venue!.name,
      starts_at:
        event.sessions[
          kind.startsWith("rescheduled") || kind === "came-back" ? 1 : 0
        ].starts_at!,
      // Somebody is inside already on the first of these.
      checked_in_at: kind === "started" && !index ? at(0, 9) : null,
      transfer:
        kind === "older" ? undefined : labSending(kind, index, status[index]),
      category_name,
      label,
      is_numbered,
      admission_number: 1,
      code: status[index] === "valid" ? code : "",
      status: status[index],
    }));
}
export function labCare(kind: LabTickets): BookingCare {
  const [first, second] = labEvents()[0].sessions;
  const back = kind === "came-back";
  const moved = kind.startsWith("rescheduled") || back;
  const off = kind.startsWith("canceled");
  const refunding = kind === "refund" || kind === "uncertain";
  const state = kind === "uncertain" ? "uncertain" : "processing";
  return {
    mode: moved
      ? "declined_reschedule"
      : off
        ? "organizer_cancel"
        : "voluntary",
    schedule:
      moved || off
        ? {
            id: labId(13, 1),
            revision: 1,
            action: moved ? "reschedule" : "cancel",
            reason: moved
              ? "The hall needs one more day for repairs after the storm."
              : "The band cannot travel this week. We are sorry.",
            old_start: first.starts_at!,
            old_end: null,
            new_start: moved ? second.starts_at : null,
            new_end: null,
            decision: back ? "declined" : moved ? "pending" : null,
            changed_at: at(-1, 12),
            decided_at: back ? at(-1, 13) : null,
          }
        : null,
    effective_start: first.starts_at,
    original_start: first.starts_at,
    terms: policy,
    legacy_state: null,
    legacy_needed: false,
    options: labTickets(kind)
      .map((ticket, index) => {
        const paid = ticket.is_numbered ? 110_000 : 55_000;
        const busy = refunding && index === 1;
        const passed = ticket.status === "passed_on";
        const repaid = back && ticket.status === "canceled";
        return {
          id: ticket.id,
          label: ticket.is_numbered
            ? ticket.label
            : `${ticket.label} · Admission 1`,
          paid_minor: paid,
          refund_minor: passed ? 0 : moved || off ? paid : paid * 0.8,
          eligible: !busy && !passed && !repaid,
          reason: busy
            ? "A refund for this ticket is in progress."
            : passed
              ? "You passed this ticket on."
              : repaid
                ? "This ticket was canceled."
                : null,
        };
      })
      .filter((_, index) => kind !== "refund" || index < 2),
    refunds: refunding
      ? [
          {
            id: labId(8, 1),
            booking_id: labId(6, 0),
            provider: "demo",
            amount_minor: 88_000,
            reason: "voluntary",
            state,
            created_at: at(-1, 14),
            updated_at: at(-1, 14),
            items: [{ ticket_id: labId(7, 2), amount_minor: 88_000 }],
            history: (["processing", state] as const)
              .slice(0, kind === "uncertain" ? 2 : 1)
              .map((entry, index) => ({
                id: index + 1,
                state: entry,
                created_at: at(-1, 14 + index),
                detail: null,
                provider_reference: null,
              })),
          },
        ]
      : [],
  };
}
/** Bookings from every part of "My tickets". */
export function labMyBookings(): MyBooking[] {
  const [music, bangla, film, comedy, sport, , , talk] = labEvents();
  const booking = (
    index: number,
    event: EventDetail,
    starts_at: string,
    tickets?: MyBooking["tickets"],
  ): MyBooking => ({
    id: labId(6, index),
    event_title: event.title,
    venue_name: event.venue!.name,
    starts_at,
    confirmed_at: at(-1, 12),
    tickets,
  });
  const seats = (...labels: string[]) =>
    labels.map((label) => ({ label, status: "valid" as const }));
  return [
    booking(0, music, at(2, 19), seats("Main D5", "Main D6", "Standing floor")),
    booking(1, film, at(4, 18), [
      ...seats("Main F7", "Main F8"),
      { label: "Main F9", status: "passed_on" },
    ]),
    booking(2, comedy, at(9, 20), [{ label: "Seat", status: "canceled" }]),
    booking(7, bangla, at(11, 19), [
      { label: "Lawn", status: "schedule_hold" },
      { label: "Lawn", status: "schedule_hold" },
    ]),
    booking(3, talk, at(16, 17)),
    booking(4, sport, at(-3, 15)),
    booking(5, film, at(-12, 18)),
    booking(6, comedy, at(-40, 20)),
  ];
}
/** The first booking is for nobody but other people now. */
export const labPassedOn = () =>
  labMyBookings()
    .slice(0, 2)
    .map((booking, index) =>
      index
        ? booking
        : {
            ...booking,
            tickets: booking.tickets?.map(({ label }) => ({
              label,
              status: "passed_on" as const,
            })),
          },
    );
/** What this person was given, among what they bought. It comes first. */
export const labGiven = (): MyEntry[] => [
  ...givenTickets(
    labTickets("given").map((ticket) => ({ ...ticket, starts_at: at(1, 19) })),
  ),
  ...labMyBookings().slice(1, 3),
  ...givenTickets(
    labTickets("given-one").map((ticket) => ({
      ...ticket,
      id: labId(7, 9),
      session_id: labId(3, 9),
      event_title: labEvents()[7].title,
      starts_at: at(-6, 19),
    })),
  ),
];
export const labWaitlist = (): WaitlistEntry[] =>
  (
    ["offered", "queued", "accepted", "expired", "declined", "closed"] as const
  ).map((state, index) => {
    const event = labEvents()[[3, 2, 0, 4, 7, 1][index]];
    const answered = state === "offered" || state === "accepted";
    return {
      id: labId(10, index),
      state,
      deadline:
        answered || state === "expired" ? at(answered ? 0 : -1, 23) : null,
      booking_id: state === "accepted" ? labId(6, 0) : null,
      event_title: event.title,
      event_slug: event.slug,
      category_name: event.tickets[0]?.name ?? "Seat",
      starts_at: event.sessions[0].starts_at!,
      quantity: (index % 3) + 1,
    };
  });
export const labNotices = (): Notice[] => [
  {
    id: labId(11, 3),
    kind: "transfer",
    title: "Someone wants to give you a ticket",
    message: "Open the offer to see who it is from and when it runs out.",
    booking_id: null,
    waitlist_id: null,
    ticket_id: null,
    transfer_id: labId(14, 1),
    delivered_at: at(0, 10),
    read_at: null,
    event_title: labEvents()[0].title,
  },
  {
    id: labId(11, 0),
    kind: "waitlist",
    title: "A seat is available",
    message: "Accept the offer before it expires tonight.",
    booking_id: null,
    waitlist_id: labId(10, 0),
    delivered_at: at(0, 9),
    read_at: null,
    event_title: labEvents()[3].title,
  },
  {
    id: labId(11, 2),
    kind: "reschedule",
    title: "Session rescheduled",
    message: "The hall has no power on the first date. We are sorry.",
    booking_id: labId(6, 7),
    waitlist_id: null,
    delivered_at: at(0, 8),
    read_at: null,
    event_title: labEvents()[1].title,
  },
  {
    id: labId(11, 1),
    kind: "refund",
    title: "Refund update",
    message: "Your refund is being processed.",
    booking_id: labId(6, 0),
    waitlist_id: null,
    delivered_at: at(-1, 15),
    read_at: at(-1, 16),
  },
  {
    id: labId(11, 4),
    kind: "transfer",
    title: "The ticket is yours",
    message: "Its code is new. Open it to show it at the door.",
    booking_id: null,
    waitlist_id: null,
    ticket_id: labId(7, 1),
    transfer_id: labId(14, 1),
    delivered_at: at(-1, 14),
    read_at: at(-1, 16),
    event_title: labEvents()[0].title,
  },
];

const labFeedback = "Please say which entrance guests should use.";
/** Nearly empty, as after a first save. */
export const labDraft = (): EventDetail => ({
  ...labEvents()[8],
  title: "Paper Lantern Planet",
  status: "draft",
  description: "",
  venue: { name: "Riverside Cinema", address: "", city: "" },
  sessions: [{ ...labEvents()[8].sessions[0], starts_at: null, ends_at: null }],
  poster: null,
  next_session: null,
});
/** A host's events, by status. */
export function labHostGroups(): HostGroup[] {
  const [music, bangla, , comedy, sport, fair, , bass] = labEvents();
  const group = (
    status: EventStatus,
    events: EventDetail[],
    total = events.length,
  ): HostGroup => ({
    status,
    events: events.map((event) => ({ ...event, status })),
    total,
    feedback:
      status === "changes_requested" ? { [events[0].id]: labFeedback } : {},
  });
  return [
    group("changes_requested", [bass]),
    group("draft", [labDraft(), { ...fair, poster: null }]),
    group("pending_review", [bangla]),
    group(
      "published",
      [music, { ...comedy, next_session: at(0, 20) }, labClosed(sport)],
      24,
    ),
  ];
}
export const labHost = {
  organizer_name: "Rooftop Sessions",
  contact_email: "hello@example.com",
  contact_phone: "+8801700000000",
  description:
    "We run small acoustic nights on rooftops and in borrowed halls, usually for under two hundred people.",
  approved_at: "2026-11-02T08:00:00Z",
};
/** What happened to an event that was sent back once and then approved. */
export const labHistory = (last: EventStatus): EventReview[] => {
  const steps: [EventStatus, EventStatus | null, number][] = [
    ["draft", null, -9],
    ["pending_review", "draft", -7],
    ["changes_requested", "pending_review", -6],
    ["pending_review", "changes_requested", -5],
    ["published", "pending_review", -4],
  ];
  const end = steps.findLastIndex(([status]) => status === last);
  return steps
    .slice(0, end + 1)
    .map(([status, before, days], index) => ({
      id: labId(12, index),
      event_id: labEvents()[0].id,
      actor_id: labId(9, index === 2 || index === 4 ? 1 : 0),
      previous_status: before,
      new_status: status,
      feedback: status === "changes_requested" ? labFeedback : null,
      created_at: at(days, 11),
    }))
    .reverse();
};
export const labOperations = (): EventOperations => ({
  title: labEvents()[0].title,
  policy,
  server_now: new Date().toISOString(),
  sessions: labEvents()[0].sessions.map((session, index) => ({
    id: session.id,
    starts_at: session.starts_at!,
    ends_at: session.ends_at,
    revision: 1,
    canceled_at: session.canceled_at ?? null,
    unused: [38, 12, 0][index],
    passed_on: [5, 0, 0][index],
  })),
  history: [
    {
      id: labId(13, 0),
      revision: 1,
      action: "cancel",
      reason: "The hall is closed for repairs that evening.",
      old_start: labEvents()[0].sessions[2].starts_at!,
      old_end: null,
      new_start: null,
      new_end: null,
      session_id: labEvents()[0].sessions[2].id,
      created_at: at(-1, 12),
      actor_id: labId(9, 0),
    },
  ],
});
/** A host's events at the door: one tonight, others later, one without a date. */
export const labDoor = (): AdmissionEvent[] => {
  const [tonight, ...others] = labEvents();
  return [
    {
      id: tonight.id,
      title: tonight.title,
      sessions: [15, 19].map((hours, index) => ({
        id: tonight.sessions[index].id,
        starts_at: at(0, hours),
      })),
    },
    ...others.slice(0, 3).map(({ id, title, sessions }) => ({
      id,
      title,
      sessions: sessions.map((s) => ({ id: s.id, starts_at: s.starts_at! })),
    })),
    { id: labDraft().id, title: "", sessions: [] },
  ];
};
export const labPromos = (): PromoCampaign[] => [
  {
    id: labId(14, 1),
    event_id: labEvents()[0].id,
    version: 1,
    code: "EARLY-BIRD-2027",
    kind: "percent",
    value: 15,
    starts_at: at(3, 0),
    ends_at: at(9, 0),
    minimum_subtotal_minor: 0,
    usage_limit: null,
    per_customer_limit: null,
    enabled: true,
  },
  {
    id: labId(14, 0),
    event_id: labEvents()[0].id,
    version: 1,
    code: "MONSOON",
    kind: "fixed",
    value: 25_000,
    starts_at: at(-5, 0),
    ends_at: at(2, 0),
    minimum_subtotal_minor: 100_000,
    usage_limit: 100,
    per_customer_limit: 1,
    enabled: true,
  },
];
export const labApplication: HostApplication = {
  id: labId(15, 0),
  applicant_id: labId(9, 0),
  previous_application_id: null,
  organizer_name: "Rooftop Sessions",
  contact_email: "hello@example.com",
  contact_phone: "+8801700000000",
  description:
    "We run small acoustic nights on rooftops and in borrowed halls, usually for under two hundred people.",
  status: "rejected",
  reviewed_by: labId(9, 1),
  reviewed_at: "2026-11-02T08:00:00Z",
  feedback: "Add a phone number we can reach during events.",
  created_at: "2026-11-01T08:00:00Z",
  updated_at: "2026-11-02T08:00:00Z",
};
export const labReviews: Review[] = [
  {
    id: labId(16, 0),
    application_id: labApplication.id,
    reviewer_id: labId(9, 1),
    decision: "rejected",
    feedback: labApplication.feedback,
    created_at: "2026-11-02T08:00:00Z",
  },
];
/** Events waiting for a decision. The last one has little to go on. */
export function labQueue() {
  const [music, bangla, , , , fair, , bass] = labEvents();
  const events: EventDetail[] = [
    music,
    bangla,
    bass,
    {
      ...fair,
      title: "Pop-up",
      description: "A small fair.",
      sessions: [
        { ...fair.sessions[0], starts_at: at(1, 9), ends_at: at(2, 1) },
      ],
      next_session: at(1, 9),
    },
  ];
  return {
    events: events.map((event, index) => ({
      ...event,
      status: "pending_review" as const,
      updated_at: at(index - 6, 10 + index),
    })),
    total: events.length,
  };
}
export const labApplications = (): HostApplication[] =>
  ["Rooftop Sessions", "মঞ্চকথা", "Northside League"].map(
    (organizer_name, index) => ({
      ...labApplication,
      id: labId(15, index + 1),
      previous_application_id: index ? null : labApplication.id,
      organizer_name,
      status: "pending",
      reviewed_by: null,
      reviewed_at: null,
      feedback: null,
      created_at: at(index - 4, 12),
    }),
  );
export const labPayments = (): ReconciliationEntry[] =>
  (["amount_mismatch", "hold_expired", "currency_mismatch"] as const).map(
    (reason, index) => ({
      reference: labId(17, index),
      reason,
      received_at: at(-index, 13),
      booking_id: labId(6, index),
      booking_state: (["pending", "expired", "confirmed"] as const)[index],
      event_title: labEvents()[index].title,
      attempt_id: labId(18, index),
      outcome: "succeeded",
      amount_minor: index ? 110_000 : 100_000,
      currency: index === 2 ? "USD" : "BDT",
      expected_amount_minor: 110_000,
      expected_currency: "BDT",
    }),
  );
export const labReviewQueues = (): ReviewQueues => ({
  refunds: labCare("uncertain").refunds,
  legacy_reviews: [
    {
      booking_id: labId(6, 1),
      event_title: labEvents()[2].title,
      requested_at: at(-2, 9),
      confirmed_at: at(-30, 18),
      confirmed_starts_at: at(3, 18),
      amount_minor: 90_000,
    },
  ],
  notification_failures: [
    {
      id: labId(19, 0),
      kind: "reschedule",
      channel: "in_app",
      attempts: 5,
      completed_at: at(-1, 4),
      error_code: "23503",
    },
  ],
  email_failures: [
    {
      id: labId(19, 1),
      kind: "offer_closed",
      attempts: 5,
      completed_at: at(-1, 6),
      error_code: "SMTP_550",
    },
  ],
});
