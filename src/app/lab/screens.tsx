import Link from "next/link";
import { AccountMenuStates, ErrorState } from "./gallery";
import { HallStand } from "./hall-stand";
import { LabCheckout } from "./lab-checkout";
import {
  labApplication,
  labBookings,
  labCare,
  labCatalogue,
  labCheckouts,
  labClosed,
  labEvent,
  labEvents,
  labHall,
  labManaged,
  labManySessions,
  labMyBookings,
  labNotices,
  labOperations,
  labPromos,
  labReviews,
  labSeated,
  labSlug,
  labTicketPages,
  labTickets,
  labWaitlist,
  labWhitePoster,
  type LabCheckout as CheckoutState,
  type LabTickets,
} from "./fixtures";
import NotFound from "@/app/not-found";
import UnavailableEvent from "@/app/events/[slug]/not-found";
import { ApplicationForm } from "@/components/application-form";
import {
  ApplicationInfo,
  ReviewHistory,
  Status,
} from "@/components/application-info";
import { AuthForm } from "@/components/auth-form";
import { CheckInPanel } from "@/components/check-in-panel";
import { EventEditor } from "@/components/event-editor";
import { EventHistory, EventInfo } from "@/components/event-info";
import { EventView } from "@/components/screens/event-view";
import { EventOperations } from "@/components/event-operations";
import { EventReviewForm } from "@/components/event-review-form";
import { ManagedEvents } from "@/components/managed-events";
import { NotificationCard } from "@/components/notification-card";
import PageLoading from "@/components/page-loading";
import { PromoManager } from "@/components/promo-manager";
import { ReviewForm } from "@/components/review-form";
import { BookingTicketsView } from "@/components/screens/booking-tickets-view";
import { DashboardView } from "@/components/screens/dashboard-view";
import { ExploreView } from "@/components/screens/explore-view";
import { HomeView } from "@/components/screens/home-view";
import { MyTicketsView } from "@/components/screens/my-tickets-view";
import { WaitlistView } from "@/components/screens/waitlist-view";
import { SeatingEditor } from "@/components/seating-editor";
import { catalogueSchema, posterUrl, type EventDetail } from "@/lib/events";
import type { RoomKind } from "@/lib/hall/layout";
import { splitBookings } from "@/lib/my-tickets";
import { ticketQr } from "@/lib/ticket-document";

type Params = Record<string, string | undefined>;
type Screen = { title: string; render: (params: Params) => React.ReactNode };

function Page({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="page">
      <h1 className="page-title mb-6">{title}</h1>
      {children}
    </div>
  );
}
const event = (
  slug: string,
  given?: string,
  change?: (event: EventDetail) => EventDetail,
) => {
  const plain = labEvent(given ?? slug) ?? labEvent(slug)!;
  const found = change ? change(plain) : plain;
  return (
    <EventView
      key={found.id}
      event={found}
      seated={labSeated().includes(found.id)}
      now={Date.now()}
    />
  );
};
const home = (events: EventDetail[], failed = false) => (
  <HomeView events={events} seated={labSeated()} fullSearch failed={failed} />
);
/** Works like the real page, on the lab's events. */
const explore = (params: Params, full = true) => {
  const parsed = catalogueSchema.safeParse(params);
  const filters = parsed.success ? parsed.data : catalogueSchema.parse({});
  return (
    <ExploreView
      path="/lab/explore"
      params={params}
      filters={filters}
      result={{ ...labCatalogue(filters), full_filters: full }}
      error={
        parsed.success
          ? ""
          : "Check your filters: use a valid date, category and price range."
      }
    />
  );
};
const hallSizes = { small: [4, 6], medium: [8, 12], large: [20, 24] } as const;
/** `?size=small|medium|large` and `?view=overview|stage|top|seat`. */
const hall =
  (room: RoomKind, title: string, event: number) =>
  ({ size = "medium", view = "overview" }: Params) => {
    const [rows, columns] =
      hallSizes[size as keyof typeof hallSizes] ?? hallSizes.medium;
    const { seats, categories } = labHall(rows, columns);
    const id = seats[Math.floor(seats.length * 0.6)].id;
    return (
      <Page title={title}>
        <nav aria-label="Hall size" className="mb-4 flex gap-5">
          {Object.entries(hallSizes).map(([name, [r, c]]) => (
            <Link
              key={name}
              href={`/lab/hall-${room}?size=${name}&view=${view}`}
              aria-current={r === rows ? "true" : undefined}
              className="text-link inline-flex min-h-11 items-center aria-[current]:font-semibold"
            >
              {r}×{c}
            </Link>
          ))}
        </nav>
        <HallStand
          key={`${size} ${view}`}
          room={room}
          seats={seats}
          categories={categories}
          poster={posterUrl(labEvents()[event], 960)}
          start={
            view === "seat"
              ? { kind: "seat", id }
              : { kind: view as "overview" | "stage" | "top" }
          }
        />
      </Page>
    );
  };
async function Tickets({ kind }: { kind: LabTickets }) {
  const cards = await Promise.all(
    labTickets(kind).map(async (ticket) => ({
      ticket,
      qr: ticket.code ? await ticketQr(ticket.code) : null,
    })),
  );
  return (
    <BookingTicketsView
      id={cards[0].ticket.booking_id}
      cards={cards}
      care={labCare(kind)}
      event={labEvents()[0]}
      demo
    />
  );
}
const managed = {
  list: async () => {
    const events = labManaged().map(({ event }) => event);
    return { events, total: events.length, page: 1, pageSize: 20 };
  },
  history: async (id: string) =>
    labManaged().find(({ event }) => event.id === id)?.reviews ?? [],
};
const editable = (status: EventDetail["status"]) => ({
  ...labEvents()[0],
  status,
});

export const screens: Record<string, Screen> = {
  home: {
    title: "Home, many events",
    render: () => home(labCatalogue(catalogueSchema.parse({})).events),
  },
  "home-two": {
    title: "Home, two events",
    render: () => home(labEvents().slice(0, 2)),
  },
  "home-one": {
    title: "Home, one event",
    render: () => home(labEvents().slice(5, 6)),
  },
  "home-empty": {
    title: "Home, no events",
    render: () => home([]),
  },
  "home-failed": {
    title: "Home, events unavailable",
    render: () => home([], true),
  },
  explore: {
    title: "Explore, all events",
    render: (params) => explore(params),
  },
  "explore-filtered": {
    title: "Explore, filters in use",
    render: (params) =>
      explore({
        when: "week",
        max: "600",
        available: "1",
        sort: "price",
        ...params,
      }),
  },
  "explore-empty": {
    title: "Explore, nothing found",
    render: () => explore({ q: "opera", category: "concert" }),
  },
  "explore-invalid": {
    title: "Explore, filters that make no sense",
    render: () => explore({ min: "900", max: "100" }),
  },
  "explore-basic": {
    title: "Explore, before the search migration",
    render: () => explore({ when: "week" }, false),
  },
  event: {
    title: "Event, 8×12 seats",
    render: ({ slug }) => event(labSlug.large, slug),
  },
  "event-small": {
    title: "Event, 4×6 seats, Bangla",
    render: () => event(labSlug.small),
  },
  "event-sold-out": {
    title: "Event, sold out",
    render: () => event(labSlug.soldOut),
  },
  "event-seat-lost": {
    title: "Event, somebody took a chosen seat",
    render: () => event(labSlug.large),
  },
  "event-general": {
    title: "Event, general admission",
    render: () => event(labSlug.general),
  },
  "event-no-poster": {
    title: "Event, no poster",
    render: () => event(labSlug.noPoster),
  },
  "event-white-poster": {
    title: "Event, white poster (hardest to read on)",
    render: () =>
      event(labSlug.large, undefined, (found) => ({
        ...found,
        id: labWhitePoster,
      })),
  },
  "event-sessions": {
    title: "Event, many sessions",
    render: () => event(labSlug.large, undefined, labManySessions),
  },
  "event-closed": {
    title: "Event, every session over or canceled",
    render: () => event(labSlug.large, undefined, labClosed),
  },
  ...Object.fromEntries(
    (
      [
        ["concert", "Concert hall", 0],
        ["cinema", "Cinema", 2],
        ["comedy", "Comedy club", 3],
        ["sports", "Sports stand", 4],
        ["auditorium", "Auditorium", 7],
      ] as const
    ).map(([room, title, event]): [string, Screen] => [
      `hall-${room}`,
      {
        title: `3D hall, ${title.toLowerCase()}`,
        render: hall(room, title, event),
      },
    ]),
  ),
  ...Object.fromEntries(
    (Object.entries(labCheckouts) as [CheckoutState, string][]).map(
      ([state, title]): [string, Screen] => [
        `checkout-${state}`,
        {
          title: `Checkout, ${title}`,
          render: () => (
            <div className="page">
              <LabCheckout
                bookings={labBookings()}
                first={state}
                event={labEvents()[0]}
              />
            </div>
          ),
        },
      ],
    ),
  ),
  ...Object.fromEntries(
    (Object.entries(labTicketPages) as [LabTickets, string][]).map(
      ([kind, title]): [string, Screen] => [
        `tickets-${kind}`,
        { title: `Tickets, ${title}`, render: () => <Tickets kind={kind} /> },
      ],
    ),
  ),
  "my-tickets": {
    title: "My tickets",
    render: () => {
      const now = Date.now();
      return (
        <MyTicketsView
          {...splitBookings(labMyBookings(), now)}
          look={labEvents()[0]}
          now={now}
          page={1}
          pages={2}
        />
      );
    },
  },
  "my-tickets-empty": {
    title: "My tickets, none yet",
    render: () => (
      <MyTicketsView
        upcoming={[]}
        past={[]}
        look={null}
        now={Date.now()}
        page={1}
        pages={0}
      />
    ),
  },
  waitlist: {
    title: "My waitlist, every state",
    render: () => <WaitlistView entries={labWaitlist()} />,
  },
  account: {
    title: "Account",
    render: () => (
      <DashboardView
        viewer={{
          id: labApplication.applicant_id,
          email: "nadia@example.com",
          roles: ["customer", "admin"],
        }}
        profile={{
          display_name: "Nadia",
          created_at: labApplication.created_at,
        }}
        latest={labApplication}
        denied
      />
    ),
  },
  inbox: {
    title: "Notifications",
    render: () => (
      <Page title="Notifications">
        <div className="grid gap-4">
          {labNotices().map((notice) => (
            <NotificationCard key={notice.id} notice={notice} />
          ))}
        </div>
      </Page>
    ),
  },
  "sign-in": {
    title: "Sign in and register",
    render: () => (
      <div className="page grid items-start gap-6 md:grid-cols-2">
        <section className="panel" aria-label="Sign in">
          <AuthForm mode="login" configured />
        </section>
        <section className="panel" aria-label="Register">
          <AuthForm mode="register" configured={false} />
        </section>
      </div>
    ),
  },
  "host-application": {
    title: "Host application",
    render: () => (
      <Page title="Become a host">
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section className="panel" aria-label="Application form">
            <ApplicationForm
              previous={labApplication}
              email={labApplication.contact_email}
            />
          </section>
          <section className="panel space-y-6" aria-label="Application review">
            <div className="flex flex-wrap gap-2">
              <Status status="pending" />
              <Status status="approved" />
              <Status status="rejected" />
            </div>
            <ApplicationInfo application={labApplication} />
            <ReviewHistory
              reviews={labReviews}
              applications={[labApplication]}
              showReviewer
            />
            <ReviewForm id={labApplication.id} />
          </section>
        </div>
      </Page>
    ),
  },
  host: {
    title: "Host dashboard",
    render: () => (
      <Page title="Host dashboard">
        <ManagedEvents
          repository={managed}
          hostId={labApplication.applicant_id}
        />
      </Page>
    ),
  },
  editor: {
    title: "Event editor",
    render: () => (
      <Page title="Edit event">
        <EventEditor event={editable("published")} />
        <SeatingEditor event={editable("published")} />
        <EventHistory reviews={labManaged()[0].reviews} />
      </Page>
    ),
  },
  "editor-locked": {
    title: "Event editor, in review",
    render: () => (
      <Page title="Edit event">
        <EventEditor event={editable("pending_review")} />
      </Page>
    ),
  },
  operations: {
    title: "Schedule and refund policy",
    render: () => (
      <Page title="Schedule and refund policy">
        <EventOperations id={labEvents()[0].id} operations={labOperations()} />
      </Page>
    ),
  },
  promos: {
    title: "Promo campaigns",
    render: () => (
      <Page title="Promo campaigns">
        <PromoManager eventId={labEvents()[0].id} campaigns={labPromos()} />
      </Page>
    ),
  },
  "admin-review": {
    title: "Admin event review",
    render: () => (
      <div className="page">
        <EventInfo event={editable("pending_review")} />
        <EventReviewForm id={labEvents()[0].id} version={1} />
        <EventHistory reviews={labManaged()[0].reviews} />
      </div>
    ),
  },
  "check-in": {
    title: "Ticket check-in",
    render: () => (
      <Page title="Ticket check-in">
        <CheckInPanel
          events={labEvents()
            .slice(0, 3)
            .map(({ id, title, sessions }) => ({
              id,
              title,
              sessions: sessions.map((s) => ({
                id: s.id,
                starts_at: s.starts_at!,
              })),
            }))}
        />
      </Page>
    ),
  },
  menus: {
    title: "Account menu by role",
    render: () => (
      <Page title="Account menu by role">
        <AccountMenuStates />
      </Page>
    ),
  },
  loading: { title: "Loading", render: () => <PageLoading /> },
  error: { title: "Error", render: () => <ErrorState /> },
  "not-found": { title: "Not found", render: () => <NotFound /> },
  unavailable: {
    title: "Event unavailable",
    render: () => <UnavailableEvent />,
  },
};
