import { AccountMenuStates, ErrorState } from "./gallery";
import {
  labApplication,
  labBooking,
  labCare,
  labEvent,
  labEvents,
  labManaged,
  labNotices,
  labOperations,
  labPromos,
  labReviews,
  labSlug,
  labTickets,
  labWaitlist,
} from "./fixtures";
import Loading from "@/app/loading";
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
import { CheckoutPanel } from "@/components/checkout-panel";
import { EventEditor } from "@/components/event-editor";
import { EventHistory, EventInfo } from "@/components/event-info";
import { EventOperations } from "@/components/event-operations";
import { EventReviewForm } from "@/components/event-review-form";
import { ManagedEvents } from "@/components/managed-events";
import { NotificationCard } from "@/components/notification-card";
import { PromoManager } from "@/components/promo-manager";
import { ReviewForm } from "@/components/review-form";
import { BookingTicketsView } from "@/components/screens/booking-tickets-view";
import { DashboardView } from "@/components/screens/dashboard-view";
import { ExploreView } from "@/components/screens/explore-view";
import { HomeView } from "@/components/screens/home-view";
import { SeatBooking } from "@/components/seat-booking";
import { SeatingEditor } from "@/components/seating-editor";
import { WaitlistCard } from "@/components/waitlist";
import { catalogueSchema, type EventDetail } from "@/lib/events";
import { ticketQr } from "@/lib/ticket-document";

type Screen = { title: string; render: (slug?: string) => React.ReactNode };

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
const event = (slug: string, given?: string) => {
  const found = labEvent(given ?? slug) ?? labEvent(slug)!;
  return (
    <div className="page" key={found.id}>
      <EventInfo event={found} />
      <SeatBooking event={found} />
    </div>
  );
};
const explore = (
  events: EventDetail[],
  params: Record<string, string> = {},
) => (
  <ExploreView
    params={params}
    filters={catalogueSchema.parse(params)}
    result={{ events, total: events.length }}
    error=""
  />
);
async function Tickets() {
  const cards = await Promise.all(
    labTickets().map(async (ticket) => ({
      ticket,
      qr: ticket.code ? await ticketQr(ticket.code) : null,
    })),
  );
  return (
    <BookingTicketsView
      id={cards[0].ticket.booking_id}
      cards={cards}
      care={labCare()}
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
    render: () => (
      <HomeView
        signedIn={false}
        events={labEvents().slice(0, 3)}
        failed={false}
      />
    ),
  },
  "home-one": {
    title: "Home, one event",
    render: () => (
      <HomeView signedIn events={labEvents().slice(0, 1)} failed={false} />
    ),
  },
  "home-empty": {
    title: "Home, no events",
    render: () => <HomeView signedIn={false} events={[]} failed={false} />,
  },
  explore: {
    title: "Explore, all events",
    render: () => explore(labEvents()),
  },
  "explore-empty": {
    title: "Explore, nothing found",
    render: () => explore([], { q: "opera", category: "concert" }),
  },
  event: {
    title: "Event, 8×12 seats",
    render: (slug) => event(labSlug.large, slug),
  },
  "event-small": {
    title: "Event, 4×6 seats, Bangla",
    render: () => event(labSlug.small),
  },
  "event-sold-out": {
    title: "Event, sold out",
    render: () => event(labSlug.soldOut),
  },
  "event-general": {
    title: "Event, general admission",
    render: () => event(labSlug.general),
  },
  "event-no-poster": {
    title: "Event, no poster",
    render: () => event(labSlug.noPoster),
  },
  ...Object.fromEntries(
    (["pending", "failed", "expired", "review", "confirmed"] as const).map(
      (state): [string, Screen] => [
        `checkout-${state}`,
        {
          title: `Checkout, ${state}`,
          render: () => (
            <div className="page">
              <CheckoutPanel booking={labBooking(state)} demo />
            </div>
          ),
        },
      ],
    ),
  ),
  tickets: {
    title: "Tickets and refunds",
    render: () => <Tickets />,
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
    title: "Notifications and waitlist",
    render: () => (
      <Page title="Notifications">
        <div className="grid gap-4">
          {labNotices().map((notice) => (
            <NotificationCard key={notice.id} notice={notice} />
          ))}
          <h2 className="mt-6 text-3xl">My waitlist</h2>
          {labWaitlist().map((entry) => (
            <WaitlistCard key={entry.id} entry={entry} />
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
  loading: { title: "Loading", render: () => <Loading /> },
  error: { title: "Error", render: () => <ErrorState /> },
  "not-found": { title: "Not found", render: () => <NotFound /> },
  unavailable: {
    title: "Event unavailable",
    render: () => <UnavailableEvent />,
  },
};
