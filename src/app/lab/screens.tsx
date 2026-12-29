import Link from "next/link";
import {
  AccountMenuStates,
  DoorResultStates,
  ErrorState,
  WorkspaceErrorState,
} from "./gallery";
import { HallStand } from "./hall-stand";
import { LabCases } from "./lab-cases";
import { LabCheckout } from "./lab-checkout";
import {
  LabReporting,
  LabReviews,
  type LabForm,
  type LabReportForm,
} from "./lab-reviews";
import { LabTicketPage } from "./lab-ticket-page";
import { labReport, labReportEvent, type LabReport } from "./report-fixtures";
import {
  labCases,
  labRatings,
  labVisits,
  type LabReviews as LabRatings,
} from "./review-fixtures";
import {
  labApplication,
  labApplications,
  labBookings,
  labCare,
  labCatalogue,
  labCheckouts,
  labClosed,
  labEvent,
  labDoor,
  labDraft,
  labLists,
  labSales,
  labSalesHall,
  labEvents,
  labGrand,
  labHall,
  labSections,
  labHistory,
  labLayout,
  labPlans,
  labGiven,
  labHost,
  labId,
  labHostGroups,
  labManySessions,
  labAddress,
  labMyBookings,
  labPassedOn,
  labNotices,
  labOffer,
  labOffers,
  labOperations,
  labPayments,
  labPromos,
  labQueue,
  labReviewQueues,
  labReviews,
  labSeated,
  labSlug,
  labTicketPages,
  labTickets,
  labWaitlist,
  labWhitePoster,
  type LabCheckout as CheckoutState,
  type LabOffer,
  type LabTickets,
} from "./fixtures";
import { labGuests, labInvitation, labPrivate } from "./guest-fixtures";
import { LabGuests } from "./lab-guests";
import { LabEarningsPage, LabSettlements } from "./lab-payouts";
import {
  labAdminComplaints,
  labBuyerComplaints,
  labHostComplaints,
  labPoints,
} from "./aftercare-fixtures";
import { AssistantButton } from "@/components/assistant-button";
import { AssistantPlace } from "@/components/assistant-place";
import { BookingTicketsView } from "@/components/screens/booking-tickets-view";
import {
  AdminComplaintsView,
  HostComplaintsView,
} from "@/components/screens/complaints-view";
import { PointsView } from "@/components/screens/points-view";
import {
  labDecided,
  labEarnings,
  labAccount,
  labPayout,
  labSettlements,
  labSummary,
  type LabEarnings,
  type LabPayout,
} from "./payout-fixtures";
import { PayoutsNotReady } from "@/components/screens/earnings-view";
import { GuestsView } from "@/components/screens/guests-view";
import { HelpView } from "@/components/screens/help-view";
import { PayoutView } from "@/components/screens/payout-view";
import { PrivacyView } from "@/components/screens/privacy-view";
import { ReceiptView } from "@/components/screens/receipt-view";
import { SettlementsView } from "@/components/screens/settlements-view";
import { TermsView } from "@/components/screens/terms-view";
import type { Invitation } from "@/lib/guests";
import type { RefundRecord } from "@/lib/post-purchase";
import NotFound from "@/app/not-found";
import { EventUnavailable } from "@/components/screens/event-unavailable-view";
import { AuthForm } from "@/components/auth-form";
import { ConfirmEmail } from "@/components/confirm-email";
import { ForgotPassword } from "@/components/forgot-password";
import { EventEditor } from "@/components/event-editor";
import { EventFrame } from "@/components/event-frame";
import { EventHistory } from "@/components/event-history";
import { EventReviews, OrganizerAverage } from "@/components/event-reviews";
import { CheckInView } from "@/components/screens/check-in-view";
import { AdminApplicationView } from "@/components/screens/admin-application-view";
import { AdminApplicationsView } from "@/components/screens/admin-applications-view";
import { AdminEventView } from "@/components/screens/admin-event-view";
import { AdminEventsView } from "@/components/screens/admin-events-view";
import { AdminReviewsView } from "@/components/screens/admin-reviews-view";
import { PaymentsView } from "@/components/screens/payments-view";
import { RefundReviewView } from "@/components/screens/refund-review-view";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/ui/notice";
import WorkspaceLoading from "@/components/workspace-loading";
import WorkspaceMissing from "@/components/workspace-missing";
import { WorkspaceFrame } from "@/components/workspace-frame";
import { WorkspaceNav } from "@/components/workspace-nav";
import { HostApplicationView } from "@/components/screens/host-application-view";
import { HostView } from "@/components/screens/host-view";
import { InboxView } from "@/components/screens/inbox-view";
import { EventView } from "@/components/screens/event-view";
import { EventOperations } from "@/components/event-operations";
import PageLoading from "@/components/page-loading";
import { PromoManager } from "@/components/promo-manager";
import { DashboardView } from "@/components/screens/dashboard-view";
import { ExploreView } from "@/components/screens/explore-view";
import { HomeView } from "@/components/screens/home-view";
import { MyReviewsView } from "@/components/screens/my-reviews-view";
import { MyTicketsView } from "@/components/screens/my-tickets-view";
import {
  OfferMissing,
  OfferSignedOut,
} from "@/components/screens/offer-closed-view";
import { OfferView } from "@/components/screens/offer-view";
import { WaitlistView } from "@/components/screens/waitlist-view";
import { BasicSeating } from "@/components/seating-basic";
import { SeatingEditor } from "@/components/seating-editor";
import { ReportsNotReady, ReportView } from "@/components/screens/report-view";
import { catalogueSchema } from "@/lib/event-schemas";
import { posterUrl, type EventDetail } from "@/lib/events";
import type { Role } from "@/lib/domain";
import type { RoomKind } from "@/lib/hall/kinds";
import { workspaceGroups } from "@/lib/navigation";
import { splitBookings } from "@/lib/my-tickets";
import { section, type PlannedSection } from "@/lib/seating";
import { ticketQr } from "@/lib/ticket-document";

type Params = Record<string, string | undefined>;
type Screen = { title: string; render: (params: Params) => React.ReactNode };

/** A workspace page with its menu, as someone with these roles sees it. */
const work = (
  at: string,
  children: React.ReactNode,
  roles: Role[] = ["customer", "host"],
) => (
  <WorkspaceFrame
    nav={<WorkspaceNav groups={workspaceGroups(roles, true, true)} at={at} />}
  >
    {children}
  </WorkspaceFrame>
);
/** Its links and filters lead to the screen with all events. */
const report = (title: string, kind: LabReport, event?: string): Screen => ({
  title: `Report, ${title}`,
  render: (params) =>
    work(
      "/host/reports",
      <ReportView
        {...labReport(kind, { event, ...params })}
        path="/lab/reports"
      />,
    ),
});
const person = (...roles: Role[]) => ({
  id: labApplication.applicant_id,
  email: "nadia@example.com",
  roles,
});
const profile = {
  display_name: "Nadia",
  created_at: labApplication.created_at,
};
/** The editor under its event's title, with the seating editor inside. */
const oneSection = [section("Main", 8, 12)];
const editor = (
  event: EventDetail,
  sections: PlannedSection[],
  {
    feedback,
    booked,
    basic,
  }: { feedback?: string; booked?: boolean; basic?: boolean } = {},
) => {
  const saved = labLayout(event, sections, booked);
  const [first] = saved.categories;
  return work(
    `/host/events/${event.id}`,
    <EventFrame event={event} current="details">
      {feedback && (
        <Notice tone="warning" className="mb-8">
          <h2 className="text-base">Changes requested</h2>
          <p>{feedback}</p>
        </Notice>
      )}
      <EventEditor
        event={event}
        owner="lab"
        seats={!basic && first?.kind === "numbered" ? first.capacity : null}
      >
        {basic ? (
          <BasicSeating
            event={event}
            current={
              sections.length
                ? { category: first.id, layout: { rows: 8, columns: 12 } }
                : null
            }
          />
        ) : (
          <SeatingEditor event={event} saved={saved} owner="lab" />
        )}
      </EventEditor>
      <div className="mt-14 max-w-2xl">
        <EventHistory
          reviews={labHistory(event.status)}
          hostId={event.host_id}
        />
      </div>
    </EventFrame>,
  );
};

/** Another page of the same event. */
const hosted = (current: "promos" | "operations", children: React.ReactNode) =>
  work(
    `/host/events/${labEvents()[0].id}/${current}`,
    <EventFrame event={labEvents()[0]} current={current}>
      {children}
    </EventFrame>,
  );
const admin = (at: string, children: React.ReactNode) =>
  work(at, children, ["customer", "admin"]);
/** One from the queue, or a live one that is not in it any more. */
function adminEvent(
  index: number,
  status: EventDetail["status"],
  given?: EventDetail,
  sections: PlannedSection[] = [],
) {
  const { events, total } = labQueue();
  const event =
    given ??
    (status === "published"
      ? { ...labEvents()[index], status }
      : events[index]);
  return admin(
    `/admin/events/${event.id}`,
    <AdminEventView
      event={event}
      numbered={
        labSeated().includes(event.id) ? (event.tickets[0]?.id ?? null) : null
      }
      hall={sections.length ? labLayout(event, sections) : null}
      reviews={labHistory(status)}
      queue={events}
      total={total}
      now={Date.now()}
    />,
  );
}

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
/** The page of a private event, for a guest or for its host. */
const forGuest = (title: string, guest: Invitation | null): Screen => ({
  title: `Private event, ${title}`,
  render: () => (
    <EventView event={labPrivate()} seated now={Date.now()} guest={guest} />
  ),
});
const guestList = (title: string, children: () => React.ReactNode): Screen => ({
  title: `Guests, ${title}`,
  render: () => work(`/host/events/${labPrivate().id}/guests`, children()),
});
const earned = (title: string, kind: LabEarnings): Screen => ({
  title: `Earnings, ${title}`,
  render: () =>
    work(
      "/host/earnings",
      <LabEarningsPage first={labEarnings(kind)} account={labAccount} />,
    ),
});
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
const onSale = (found: EventDetail, seated = false) => (
  <EventView event={found} seated={seated} now={Date.now()} />
);
/** The page of an event with what people who were there say. */
const reviewed = (
  kind: LabRatings,
  {
    slug = labSlug.general,
    page = 1,
    signedIn = false,
  }: { slug?: string; page?: number; signedIn?: boolean } = {},
) => {
  const found = labEvent(slug)!;
  const ratings = labRatings(kind);
  const view = (
    <EventView
      event={found}
      seated={labSeated().includes(found.id)}
      now={Date.now()}
      organizerAverage={<OrganizerAverage ratings={ratings} />}
      reviews={
        <EventReviews
          event={found.id}
          ratings={ratings}
          organizer={found.organizer_name}
          page={page}
          href={(to) =>
            to > 1
              ? "/lab/event-reviews-last#reviews"
              : "/lab/event-reviews#reviews"
          }
        />
      }
    />
  );
  // The site's header says who is there. The lab's is always signed out.
  return signedIn ? <div data-signed-in>{view}</div> : view;
};
const cases = (list: "waiting" | "hidden") =>
  admin(
    "/admin/reviews",
    <LabCases
      key={list}
      first={labCases().filter(({ waiting, hidden_reason }) =>
        list === "waiting" ? waiting : hidden_reason !== null,
      )}
      list={list}
    />,
  );
const reporting = (title: string, step: LabReportForm): Screen => ({
  title: `Report a review, ${title}`,
  render: () => (
    <LabReporting key={step} step={step}>
      {reviewed("one", { slug: labSlug.small })}
    </LabReporting>
  ),
});
const reviewForm = (title: string, form: LabForm): Screen => ({
  title: `Review form, ${title}`,
  render: () =>
    work(
      "/dashboard/reviews",
      <LabReviews key={form} first={labVisits()} form={form} />,
      ["customer"],
    ),
});
/** The same page for a hall with sections and a balcony. */
const grand = (kind: Parameters<typeof labGrand>[0]) => (
  <EventView event={labGrand(kind)} seated now={Date.now()} />
);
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
const hallSizes = {
  small: () => ({ ...labHall(4, 6), sections: undefined }),
  medium: () => ({ ...labHall(8, 12), sections: undefined }),
  large: () => ({ ...labHall(20, 24), sections: undefined }),
  theatre: () => labSections("theatre"),
  full: () => labSections("full"),
  stands: () => labSections("stands"),
};
/** `?size=small|medium|large|theatre|full|stands` and `?view=overview|stage|top|seat`,
    or the name of a section. */
const hall =
  (room: RoomKind, title: string, event: number) =>
  ({ size = "medium", view = "overview" }: Params) => {
    const { seats, sections, categories } = (
      hallSizes[size as keyof typeof hallSizes] ?? hallSizes.medium
    )();
    const id = seats[Math.floor(seats.length * 0.6)].id;
    return (
      <Page title={title}>
        <nav aria-label="Hall size" className="mb-4 flex gap-5">
          {Object.keys(hallSizes).map((name) => (
            <Link
              key={name}
              href={`/lab/hall-${room}?size=${name}&view=${view}`}
              aria-current={name === size ? "true" : undefined}
              className="text-link inline-flex min-h-11 items-center aria-[current]:font-semibold"
            >
              {name[0].toUpperCase() + name.slice(1)}
            </Link>
          ))}
        </nav>
        <HallStand
          key={`${size} ${view}`}
          room={room}
          seats={seats}
          sections={sections}
          categories={categories}
          poster={posterUrl(labEvents()[event], 960)}
          title={labEvents()[event].title}
          start={
            view === "seat"
              ? { kind: "seat", id }
              : sections?.some(({ name }) => name === view)
                ? { kind: "section", name: view }
                : { kind: view as "overview" | "stage" | "top" }
          }
        />
      </Page>
    );
  };
async function Tickets({
  kind,
  send,
}: {
  kind: LabTickets;
  /** Opens "Send ticket" for the first ticket, and sends it to this address. */
  send?: string;
}) {
  const cards = await Promise.all(
    labTickets(kind).map(async (ticket) => ({
      ticket,
      qr: ticket.code ? await ticketQr(ticket.code) : null,
    })),
  );
  return (
    <LabTicketPage
      id={cards[0].ticket.booking_id}
      first={cards}
      care={kind.startsWith("given") ? null : labCare(kind)}
      event={labEvents()[kind === "sent-long" ? 1 : 0]}
      send={send}
    />
  );
}
const receipt = (title: string, refunds: RefundRecord[]): Screen => ({
  title: `Receipt, ${title}`,
  render: () => {
    const booking = labBookings().confirmed;
    return (
      <ReceiptView
        booking={booking}
        payment={booking.payment!}
        refunds={refunds}
      />
    );
  },
});
const onePayout = (kind: LabPayout): Screen => ({
  title: `A payout, ${kind}`,
  render: () =>
    work(
      "/host/earnings",
      <PayoutView
        payout={labPayout(kind)}
        back={{ href: "/host/earnings", label: "Earnings" }}
      />,
    ),
});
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
  "event-theatre": {
    title: "Event, 400 seats, stalls and a balcony",
    render: () => grand("theatre"),
  },
  "event-full": {
    title: "Event, 600 seats in four sections",
    render: () => grand("full"),
  },
  "event-stadium": {
    title: "Event, a stadium with two stands",
    render: () => grand("stands"),
  },
  "event-small": {
    title: "Event, 4×6 seats, Bangla",
    render: () => event(labSlug.small),
  },
  "event-sales": {
    title: "Event, two showtimes, a sale that ended and one to come",
    render: () => onSale(labSales()),
  },
  "event-sales-over": {
    title: "Event, every sale ended",
    render: () => onSale(labSales(true)),
  },
  "event-sales-hall": {
    title: "Event, 400 seats, the balcony not on sale",
    render: () => onSale(labSalesHall(), true),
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
  "event-reviews": {
    title: "Event, many reviews",
    render: () => reviewed("many"),
  },
  "event-reviews-last": {
    title: "Event, the last page of reviews",
    render: () => reviewed("last", { page: 22 }),
  },
  "event-reviews-signed-in": {
    title: "Event, reviews with one of their own",
    render: () => reviewed("many", { signedIn: true }),
  },
  "reporting-empty": reporting("just opened", "empty"),
  "reporting-wrong": reporting("sent without a reason", "wrong"),
  "reporting-sending": reporting("sending", "sending"),
  "reporting-refused": reporting("no longer there", "refused"),
  "reporting-sent": reporting("sent", "sent"),
  "reporting-signed-out": reporting("signed out", "signed-out"),
  "event-reviews-one": {
    title: "Event, one review",
    render: () => reviewed("one", { slug: labSlug.small }),
  },
  "event-reviews-organizer": {
    title: "Event, only the organizer has reviews",
    render: () => reviewed("organizer"),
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
        ["sports", "Stadium", 4],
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
  ...Object.fromEntries(
    (
      [
        ["empty", "empty", "", "valid"],
        ["wrong", "not an address", "arif@example", "valid"],
        ["sending", "sending", "slow@example.com", "valid"],
        ["refused", "refused", "refused@example.com", "valid"],
        ["sent", "sent", "arif@example.com", "valid"],
        ["long", "sent to a long address, Bangla", labAddress, "sent-long"],
        ["given", "by somebody who was given it", "", "given"],
      ] as const
    ).map(([name, title, to, kind]): [string, Screen] => [
      `send-${name}`,
      {
        title: `Send ticket, ${title}`,
        render: () => <Tickets kind={kind} send={to} />,
      },
    ]),
  ),
  ...Object.fromEntries(
    (Object.entries(labOffers) as [LabOffer, string][]).flatMap(
      ([kind, title]): [string, Screen][] =>
        (["recipient", "sender"] as const).map((role) => {
          const sent = role === "sender";
          return [
            `offer-${sent ? "sent-" : ""}${kind}`,
            {
              title: `Offer you ${sent ? "made" : "got"}, ${title}`,
              render: () => (
                <OfferView
                  transfer={labOffer(kind, role)}
                  event={labEvents()[kind === "long" ? 1 : 0]}
                />
              ),
            },
          ];
        }),
    ),
  ),
  "offer-signed-out": {
    title: "Offer, signed out",
    render: () => (
      <OfferSignedOut back={`/transfers/${labOffer("pending", "sender").id}`} />
    ),
  },
  "offer-missing": {
    title: "Offer, for another account or none",
    render: () => <OfferMissing email="nadia@example.com" />,
  },
  "my-tickets-given": {
    title: "My tickets, with offers and tickets from others",
    render: () => {
      const now = Date.now();
      return work(
        "/dashboard/tickets",
        <MyTicketsView
          offers={[
            labOffer("pending", "recipient"),
            { ...labOffer("long", "recipient"), id: labId(14, 2) },
          ]}
          {...splitBookings(labGiven(), now)}
          look={labEvents()[0]}
          now={now}
          page={1}
          pages={1}
        />,
        ["customer"],
      );
    },
  },
  "account-offered": {
    title: "Account, just registered, with a ticket waiting",
    render: () =>
      work(
        "/dashboard",
        <DashboardView
          viewer={person("customer")}
          profile={profile}
          home={{
            next: null,
            offers: [],
            ticketOffers: [labOffer("pending", "recipient")],
            unread: labNotices().slice(0, 1),
          }}
          now={Date.now()}
          denied={false}
        />,
        ["customer"],
      ),
  },
  "my-tickets-passed-on": {
    title: "My tickets, a booking passed on completely",
    render: () => {
      const now = Date.now();
      return work(
        "/dashboard/tickets",
        <MyTicketsView
          {...splitBookings(labPassedOn(), now)}
          look={labEvents()[2]}
          now={now}
          page={1}
          pages={1}
        />,
        ["customer"],
      );
    },
  },
  "my-tickets": {
    title: "My tickets",
    render: () => {
      const now = Date.now();
      return work(
        "/dashboard/tickets",
        <MyTicketsView
          {...splitBookings(labMyBookings(), now)}
          look={labEvents()[0]}
          now={now}
          page={1}
          pages={2}
        />,
      );
    },
  },
  "my-tickets-empty": {
    title: "My tickets, none yet",
    render: () =>
      work(
        "/dashboard/tickets",
        <MyTicketsView
          upcoming={[]}
          past={[]}
          look={null}
          now={Date.now()}
          page={1}
          pages={0}
        />,
        ["customer"],
      ),
  },
  "my-tickets-review": {
    title: "My tickets, with events to review",
    render: () => {
      const now = Date.now();
      return work(
        "/dashboard/tickets",
        <LabReviews
          first={labVisits()}
          tickets={{
            ...splitBookings(labMyBookings(), now),
            look: labEvents()[0],
            now,
            page: 1,
            pages: 1,
          }}
        />,
        ["customer"],
      );
    },
  },
  "my-reviews": {
    title: "My reviews, waiting, written and hidden",
    render: () =>
      work("/dashboard/reviews", <LabReviews first={labVisits()} />, [
        "customer",
      ]),
  },
  "my-reviews-empty": {
    title: "My reviews, none yet",
    render: () =>
      work("/dashboard/reviews", <MyReviewsView visits={[]} name="Nadia" />, [
        "customer",
      ]),
  },
  "my-reviews-missing": {
    title: "My reviews, before the migration",
    render: () =>
      work("/dashboard/reviews", <MyReviewsView visits={null} name="Nadia" />, [
        "customer",
      ]),
  },
  "review-empty": reviewForm("just opened", "empty"),
  "review-chosen": reviewForm("filled in, close to the limit", "chosen"),
  "review-wrong": reviewForm("sent without stars", "wrong"),
  "review-sending": reviewForm("sending", "sending"),
  "review-refused": reviewForm("refused", "refused"),
  "review-sent": reviewForm("sent", "sent"),
  "review-hidden": reviewForm("for one that is hidden", "hidden"),
  waitlist: {
    title: "My waitlist, every state",
    render: () =>
      work("/dashboard/waitlist", <WaitlistView entries={labWaitlist()} />),
  },
  "waitlist-empty": {
    title: "My waitlist, empty",
    render: () =>
      work("/dashboard/waitlist", <WaitlistView entries={[]} />, ["customer"]),
  },
  account: {
    title: "Account, with something to answer",
    render: () => {
      const [offer] = labWaitlist();
      return work(
        "/dashboard",
        <DashboardView
          viewer={person("customer", "host", "admin")}
          profile={profile}
          latest={{ ...labApplication, status: "approved" }}
          home={{
            next: { booking: labMyBookings()[0], look: labEvents()[0] },
            offers: [offer],
            unread: labNotices().filter(({ read_at }) => !read_at),
          }}
          now={Date.now()}
          denied={false}
        />,
        ["customer", "host", "admin"],
      );
    },
  },
  "account-new": {
    title: "Account, just registered",
    render: () =>
      work(
        "/dashboard",
        <DashboardView
          viewer={person("customer")}
          profile={profile}
          home={{ next: null, offers: [], unread: [] }}
          now={Date.now()}
          denied
        />,
        ["customer"],
      ),
  },
  "account-partly": {
    title: "Account, parts that could not be read",
    render: () =>
      work(
        "/dashboard",
        <DashboardView
          viewer={person("customer")}
          profile={profile}
          latest={labApplication}
          home={{}}
          now={Date.now()}
          denied={false}
        />,
        ["customer"],
      ),
  },
  inbox: {
    title: "Notifications",
    render: () =>
      work(
        "/dashboard/notifications",
        <InboxView notices={labNotices()} emails />,
      ),
  },
  "inbox-empty": {
    title: "Notifications, none yet",
    render: () =>
      work("/dashboard/notifications", <InboxView notices={[]} />, [
        "customer",
      ]),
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
  "confirm-email": {
    title: "Register, the code from the email",
    render: () => (
      <div className="page">
        <h1 className="page-title mb-6">New to TixWix?</h1>
        <section className="panel max-w-lg">
          <h2 className="mb-6 text-2xl">Create your account</h2>
          <ConfirmEmail email="nusrat@example.com" />
        </section>
      </div>
    ),
  },
  "forgot-password": {
    title: "Forgot password, the email and the code",
    render: () => (
      <div className="page">
        <h1 className="page-title mb-6">Forgot password?</h1>
        <div className="grid items-start gap-6 md:grid-cols-2">
          {["", "nusrat@example.com"].map((sentTo) => (
            <section key={sentTo} className="panel">
              <h2 className="mb-6 text-2xl">
                {sentTo ? "The code" : "The email"}
              </h2>
              <ForgotPassword configured sentTo={sentTo} />
            </section>
          ))}
        </div>
      </div>
    ),
  },
  ...Object.fromEntries(
    (
      [
        ["host-application", "new", null],
        ["host-application-pending", "in review", "pending"],
        ["host-application-rejected", "sent back", "rejected"],
        ["host-application-approved", "approved", "approved"],
      ] as const
    ).map(([name, title, status]): [string, Screen] => [
      name,
      {
        title: `Host application, ${title}`,
        render: () => {
          const application = status && { ...labApplication, status };
          const approved = status === "approved";
          return work(
            "/dashboard/host-application",
            <HostApplicationView
              email="nadia@example.com"
              approved={approved}
              application={application}
              applications={application ? [application] : []}
              reviews={
                status === "rejected"
                  ? labReviews
                  : approved
                    ? [
                        {
                          ...labReviews[0],
                          decision: "approved",
                          feedback: null,
                        },
                      ]
                    : []
              }
            />,
            approved ? ["customer", "host"] : ["customer"],
          );
        },
      },
    ]),
  ),
  host: {
    title: "Host dashboard",
    render: () =>
      work(
        "/host",
        <HostView groups={labHostGroups()} host={labHost} now={Date.now()} />,
      ),
  },
  "host-empty": {
    title: "Host dashboard, no events yet",
    render: () =>
      work("/host", <HostView groups={[]} host={labHost} now={Date.now()} />),
  },
  reports: report("all events", "usual"),
  "report-event": report("one event", "usual", labReportEvent),
  "report-canceled": report(
    "a canceled session and open refunds",
    "canceled",
    labReportEvent,
  ),
  "report-below": report("net sales below zero", "below", labReportEvent),
  "report-year": report("a whole year", "year"),
  "report-empty": report("nothing in the period", "empty", labReportEvent),
  "report-none": report("no events yet", "none"),
  "report-missing": {
    title: "Report, the database is not ready",
    render: () => work("/host/reports", <ReportsNotReady />),
  },
  "editor-new": {
    title: "Event editor, new event",
    render: () =>
      work(
        "/host/events/new",
        <>
          <PageHeader
            title="Create event"
            back={{ href: "/host", label: "All my events" }}
          >
            <p>A draft can be saved at any point, even with only a title.</p>
          </PageHeader>
          <EventEditor owner="lab" first="public" lists />
        </>,
      ),
  },
  "editor-draft": {
    title: "Event editor, unfinished draft",
    render: () => editor(labDraft(), []),
  },
  "editor-lists": {
    title: "Event editor, several showtimes and ticket types",
    render: () =>
      editor(labLists(), [section("Main", 4, 6, { price: 2, aisles: [] })]),
  },
  "editor-hall": {
    title: "Event editor, 400 seats with a balcony",
    render: () =>
      editor(
        { ...labGrand("theatre"), status: "draft" },
        labPlans.theatre.sections,
      ),
  },
  "editor-booked": {
    title: "Event editor, a hall with bookings",
    render: () =>
      editor(
        { ...labGrand("theatre"), status: "published" },
        labPlans.theatre.sections,
        { booked: true },
      ),
  },
  "editor-basic": {
    title: "Event editor, before the sections migration",
    render: () => editor(labDraft(), [], { basic: true }),
  },
  "editor-basic-live": {
    title: "Event editor, live, before the sections migration",
    render: () => editor(editable("published"), oneSection, { basic: true }),
  },
  editor: {
    title: "Event editor, live event",
    render: () => editor(editable("published"), oneSection),
  },
  "editor-changes": {
    title: "Event editor, changes requested",
    render: () =>
      editor({ ...labEvents()[7], status: "changes_requested" }, [], {
        feedback: "Please say which entrance guests should use.",
      }),
  },
  "editor-locked": {
    title: "Event editor, in review",
    render: () => editor(editable("pending_review"), oneSection),
  },
  operations: {
    title: "Schedule and refund policy",
    render: () =>
      hosted(
        "operations",
        <EventOperations id={labEvents()[0].id} operations={labOperations()} />,
      ),
  },
  "operations-over": {
    title: "Schedule, every session over or canceled",
    render: () =>
      hosted(
        "operations",
        <EventOperations
          id={labEvents()[0].id}
          operations={{
            ...labOperations(),
            sessions: labOperations().sessions.map((session) => ({
              ...session,
              canceled_at: session.starts_at,
            })),
          }}
        />,
      ),
  },
  promos: {
    title: "Promo campaigns",
    render: () =>
      hosted(
        "promos",
        <PromoManager
          eventId={labEvents()[0].id}
          campaigns={labPromos()}
          price={120_000}
          now={Date.now()}
        />,
      ),
  },
  "promos-empty": {
    title: "Promo campaigns, none yet",
    render: () =>
      hosted(
        "promos",
        <PromoManager
          eventId={labEvents()[0].id}
          campaigns={[]}
          price={120_000}
          now={Date.now()}
        />,
      ),
  },
  "admin-events": {
    title: "Admin, events to review",
    render: () => {
      const { events, total } = labQueue();
      return admin(
        "/admin/events",
        <AdminEventsView
          events={events}
          total={total}
          status="pending_review"
        />,
      );
    },
  },
  "admin-events-all": {
    title: "Admin, all events",
    render: () =>
      admin(
        "/admin/events",
        <AdminEventsView
          events={labHostGroups().flatMap(({ events }) => events)}
          total={45}
          status="all"
          page={2}
        />,
      ),
  },
  "admin-events-empty": {
    title: "Admin, nothing to review",
    render: () =>
      admin(
        "/admin/events",
        <AdminEventsView events={[]} total={0} status="pending_review" />,
      ),
  },
  "admin-event": {
    title: "Admin, reviewing an event",
    render: () => adminEvent(0, "pending_review"),
  },
  "admin-event-hall": {
    title: "Admin, an event with stalls and a balcony",
    render: () =>
      adminEvent(
        0,
        "pending_review",
        { ...labGrand("theatre"), status: "pending_review" },
        labPlans.theatre.sections,
      ),
  },
  "admin-event-thin": {
    title: "Admin, an event with things to check",
    render: () => adminEvent(3, "pending_review"),
  },
  "admin-event-live": {
    title: "Admin, an event that is live",
    render: () => adminEvent(0, "published"),
  },
  "admin-reviews": {
    title: "Reported reviews, every kind that waits",
    render: ({ list }) => cases(list === "hidden" ? "hidden" : "waiting"),
  },
  "admin-reviews-empty": {
    title: "Reported reviews, nothing waits",
    render: () =>
      admin("/admin/reviews", <AdminReviewsView cases={[]} list="waiting" />),
  },
  "admin-reviews-missing": {
    title: "Reported reviews, before the migration",
    render: () =>
      admin("/admin/reviews", <AdminReviewsView cases={null} list="waiting" />),
  },
  "admin-applications": {
    title: "Admin, applications to review",
    render: () =>
      admin(
        "/admin/host-applications",
        <AdminApplicationsView
          applications={labApplications()}
          total={3}
          status="pending"
        />,
      ),
  },
  "admin-applications-empty": {
    title: "Admin, no applications",
    render: () =>
      admin(
        "/admin/host-applications",
        <AdminApplicationsView applications={[]} total={0} status="pending" />,
      ),
  },
  "admin-application": {
    title: "Admin, reviewing an application",
    render: () => {
      const queue = labApplications();
      return admin(
        `/admin/host-applications/${queue[0].id}`,
        <AdminApplicationView
          application={queue[0]}
          applications={[queue[0], labApplication]}
          reviews={labReviews}
          queue={queue}
          total={3}
        />,
      );
    },
  },
  "admin-payments": {
    title: "Admin, payment reconciliation",
    render: () =>
      admin("/admin/payments", <PaymentsView entries={labPayments()} more />),
  },
  "admin-payments-empty": {
    title: "Admin, payments all add up",
    render: () => admin("/admin/payments", <PaymentsView entries={[]} />),
  },
  "admin-refunds": {
    title: "Admin, refunds and notifications",
    render: () =>
      admin(
        "/admin/post-purchase",
        <RefundReviewView review={labReviewQueues()} />,
      ),
  },
  "admin-refunds-empty": {
    title: "Admin, no refunds to look into",
    render: () =>
      admin(
        "/admin/post-purchase",
        <RefundReviewView
          review={{
            refunds: [],
            legacy_reviews: [],
            notification_failures: [],
          }}
        />,
      ),
  },
  "check-in": {
    title: "Ticket check-in",
    render: () =>
      work(
        "/check-in",
        <CheckInView events={labDoor()} now={Date.now()} host />,
      ),
  },
  "check-in-other-day": {
    title: "Ticket check-in, not today",
    render: () =>
      work(
        "/check-in",
        <CheckInView
          events={labDoor()}
          asked={labEvents()[1].id}
          now={Date.now()}
          host
        />,
      ),
  },
  "check-in-empty": {
    title: "Ticket check-in, no events",
    render: () => work("/check-in", <CheckInView events={[]} now={0} host />),
  },
  "check-in-results": {
    title: "What the door shows",
    render: () => (
      <Page title="What the door shows">
        <DoorResultStates />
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
  "work-loading": {
    title: "Workspace, loading",
    render: () => work("/host", <WorkspaceLoading />),
  },
  "work-error": {
    title: "Workspace, error",
    render: () => work("/host", <WorkspaceErrorState />),
  },
  "work-missing": {
    title: "Workspace, not found",
    render: () => work("/host/events/unknown", <WorkspaceMissing />),
  },
  error: { title: "Error", render: () => <ErrorState /> },
  "not-found": { title: "Not found", render: () => <NotFound /> },
  unavailable: {
    title: "Event unavailable, signed out",
    render: () => <EventUnavailable email={null} />,
  },
  "unavailable-signed-in": {
    title: "Event unavailable, signed in",
    render: () => <EventUnavailable email={labAddress} />,
  },
  "private-open": forGuest("invited", labInvitation("open")),
  "private-accepted": forGuest("accepted", labInvitation("accepted", 1)),
  "private-declined": forGuest("declined", labInvitation("declined")),
  "private-host": forGuest("as its host sees it", null),
  guests: guestList("every reply", () => (
    <LabGuests event={labPrivate()} first={labGuests()} />
  )),
  "guests-empty": guestList("nobody yet", () => (
    <LabGuests
      event={{ ...labPrivate(), status: "draft" }}
      first={{ places: 24, promised: 0, guests: [] }}
    />
  )),
  "guests-public": guestList("a public event", () => (
    <GuestsView event={{ ...labPrivate(), visibility: "public" }} list={null} />
  )),
  "editor-private": {
    title: "Event editor, private event",
    render: () => editor({ ...labDraft(), visibility: "private" }, []),
  },
  earnings: earned("money in every place", "usual"),
  "earnings-below": earned("below zero after a refund", "below"),
  "earnings-empty": earned("nothing sold yet", "empty"),
  "earnings-missing": {
    title: "Earnings, before the migration",
    render: () =>
      work(
        "/host/earnings",
        <PayoutsNotReady
          title="Earnings"
          back={{ href: "/host", label: "Back to your events" }}
        />,
      ),
  },
  "earnings-no-account": {
    title: "Earnings, no payout account yet",
    render: () =>
      work(
        "/host/earnings",
        <LabEarningsPage first={labEarnings("usual")} account={null} />,
      ),
  },
  payout: onePayout("paid"),
  "payout-requested": onePayout("requested"),
  "payout-rejected": onePayout("rejected"),
  receipt: receipt("paid", []),
  "receipt-refunded": receipt("with a refund", [
    { ...labCare("refund").refunds[0], state: "succeeded" },
  ]),
  help: { title: "Help", render: () => <HelpView /> },
  terms: { title: "Terms", render: () => <TermsView /> },
  privacy: { title: "Privacy", render: () => <PrivacyView /> },
  settlements: {
    title: "Settlements, requested and decided",
    render: ({ list }) =>
      admin(
        "/admin/settlements",
        list === "decided" ? (
          <SettlementsView
            settlements={labDecided()}
            summary={labSummary}
            list="decided"
          />
        ) : (
          <LabSettlements first={labSettlements()} />
        ),
      ),
  },
  chat: {
    title: "Chat with the assistant",
    render: () => (
      <div data-signed-in>
        <HelpView />
        <AssistantButton always />
      </div>
    ),
  },
  "chat-signed-out": {
    title: "Chat, signed out, on an event's page",
    render: () => (
      <>
        {event(labSlug.general)}
        <AssistantPlace
          slug={labSlug.general}
          title={labEvent(labSlug.general)!.title}
        />
        <AssistantButton always />
      </>
    ),
  },
  "chat-booking": {
    title: "Chat on the page of a booking",
    render: () => (
      <div data-signed-in>
        <BookingTicketsView
          id={labId(6, 0)}
          cards={labTickets("valid").map((ticket) => ({ ticket, qr: null }))}
          care={labCare("valid")}
          event={labEvents()[0]}
          demo
          complaints={[]}
          assistant
        />
        <AssistantButton always />
      </div>
    ),
  },
  "tickets-complaints": {
    title: "Tickets, complaints about the booking",
    render: () => (
      <BookingTicketsView
        id={labId(6, 0)}
        cards={labTickets("valid").map((ticket) => ({ ticket, qr: null }))}
        care={labCare("valid")}
        event={labEvents()[0]}
        demo
        complaints={labBuyerComplaints()}
      />
    ),
  },
  complaints: {
    title: "Complaints, for the host",
    render: () =>
      work(
        "/host/complaints",
        <HostComplaintsView complaints={labHostComplaints()} />,
      ),
  },
  "admin-complaints": {
    title: "Complaint cases, for an administrator",
    render: () =>
      admin(
        "/admin/complaints",
        <AdminComplaintsView
          complaints={labAdminComplaints()}
          list="waiting"
        />,
      ),
  },
  points: {
    title: "My points, with every kind of entry",
    render: () =>
      work("/dashboard/points", <PointsView points={labPoints()} />),
  },
  "settlements-empty": {
    title: "Settlements, nothing waits",
    render: () =>
      admin(
        "/admin/settlements",
        <SettlementsView settlements={[]} list="requested" />,
      ),
  },
};
