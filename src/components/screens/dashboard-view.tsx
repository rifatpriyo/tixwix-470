import Link from "next/link";
import { Status } from "@/components/application-info";
import { PageHeader } from "@/components/page-header";
import { NextBooking } from "@/components/screens/my-tickets-view";
import { TicketOffers } from "@/components/ticket-offers";
import { buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { AccountHome } from "@/lib/account-home";
import type { HostApplication, Profile, Viewer } from "@/lib/domain";
import { dhakaDate, dhakaDay, textLang } from "@/lib/events";
import { noticeAbout, type WaitlistEntry } from "@/lib/post-purchase";

const more = "text-link inline-flex min-h-11 items-center text-sm";
const Unavailable = () => (
  <p className="text-sm text-muted-foreground">
    We couldn’t load this. Reload the page to try again.
  </p>
);

function Offer({ offer }: { offer: WaitlistEntry }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl bg-success-soft p-4 text-success-soft-foreground sm:px-5">
      <div className="min-w-0">
        <h3 lang={textLang(offer.event_title)} className="text-xl break-words">
          {offer.event_title}
        </h3>
        <p className="text-sm tabular-nums">
          {offer.quantity === 1
            ? "1 ticket is held for you"
            : `${offer.quantity} tickets are held for you`}{" "}
          until {dhakaDate(offer.deadline)} (Asia/Dhaka).
        </p>
      </div>
      <Link
        href={`/dashboard/waitlist?entry=${offer.id}#${offer.id}`}
        className={buttonVariants()}
      >
        Answer the offer
        <span className="sr-only"> for {offer.event_title}</span>
      </Link>
    </li>
  );
}

export function DashboardView({
  viewer,
  profile,
  latest,
  home: { next, offers, ticketOffers, unread },
  now,
  denied,
}: {
  viewer: Viewer;
  profile: Pick<Profile, "display_name" | "created_at">;
  latest?: Pick<HostApplication, "status" | "organizer_name">;
  home: AccountHome;
  now: number;
  /** Sent here from a page this account cannot open. */
  denied: boolean;
}) {
  const customer = viewer.roles.includes("customer");
  const host = viewer.roles.includes("host");
  return (
    <>
      <PageHeader title={`Welcome, ${profile.display_name || "friend"}.`} />
      {denied && (
        <Notice role="status" className="mb-8">
          That page requires additional permissions. Your current access is
          listed under Your details.
        </Notice>
      )}
      <TicketOffers offers={ticketOffers} />
      {!!offers?.length && (
        <section aria-labelledby="offers" className="mb-8">
          <h2 id="offers" className="mb-3 text-2xl">
            {offers.length === 1
              ? "A waitlist offer is waiting"
              : "Waitlist offers are waiting"}
          </h2>
          <ul className="grid gap-3">
            {offers.map((offer) => (
              <Offer key={offer.id} offer={offer} />
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-x-10 gap-y-10 @3xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        {customer && (
          <section aria-labelledby="next-event">
            <h2 id="next-event" className="mb-3 text-2xl">
              Your next event
            </h2>
            {next === undefined ? (
              <Unavailable />
            ) : next ? (
              <NextBooking
                compact
                booking={next.booking}
                event={next.look}
                now={now}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-input p-5 sm:p-6">
                <p className="font-medium">Nothing coming up.</p>
                <p className="subtle mt-1 mb-4">
                  The next event you have tickets for is shown here.
                </p>
                <Link href="/events" className={buttonVariants()}>
                  Explore events
                </Link>
              </div>
            )}
          </section>
        )}
        <section aria-labelledby="unread">
          <h2 id="unread" className="mb-3 text-2xl">
            Unread notifications
          </h2>
          {unread === undefined ? (
            <Unavailable />
          ) : unread.length ? (
            <ul className="divide-y border-y">
              {unread.slice(0, 3).map((notice) => (
                <li key={notice.id} className="py-3.5">
                  <h3 className="flex items-baseline justify-between gap-3 text-base">
                    {notice.title}
                    <span className="shrink-0 font-sans text-xs font-normal text-muted-foreground">
                      {dhakaDay(notice.delivered_at)}
                    </span>
                  </h3>
                  {noticeAbout(notice) && (
                    <p
                      lang={textLang(noticeAbout(notice)!)}
                      className="mt-1 text-sm font-medium"
                    >
                      {noticeAbout(notice)}
                    </p>
                  )}
                  <p
                    lang={textLang(notice.message)}
                    className="mt-1 line-clamp-2 text-sm text-muted-foreground"
                  >
                    {notice.message}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              You have read everything.
            </p>
          )}
          <Link href="/dashboard/notifications" className={more}>
            {unread && unread.length > 3
              ? "Read all of them"
              : unread?.length
                ? "Open notifications"
                : "Older notifications"}
          </Link>
        </section>
      </div>
      <div className="mt-12 grid gap-x-10 gap-y-10 border-t pt-8 @3xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section aria-labelledby="details">
          <h2 id="details" className="mb-4 text-2xl">
            Your details
          </h2>
          <dl className="grid gap-x-8 gap-y-5 @lg:grid-cols-2">
            {[
              ["Name", profile.display_name],
              ["Email", viewer.email],
              [
                "Current access",
                <span key="access" className="capitalize">
                  {viewer.roles.join(", ")}
                </span>,
              ],
              ["Joined (Asia/Dhaka)", dhakaDate(profile.created_at)],
            ].map(([name, value]) => (
              <div key={String(name)} className="min-w-0">
                <dt className="subtle">{name}</dt>
                <dd className="mt-0.5 font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="hosting">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 id="hosting" className="text-2xl">
              Hosting
            </h2>
            {latest && !host && <Status status={latest.status} />}
          </div>
          <p className="text-sm text-muted-foreground">
            {host || latest?.status === "approved"
              ? "You’re an approved host. Your events are on the host dashboard."
              : latest?.status === "rejected"
                ? "Your application needs a few changes. Read the feedback and send it again."
                : latest
                  ? "Your application is with our team. The decision appears here."
                  : "Do you organize events? Apply to sell tickets on TixWix."}
          </p>
          <Link
            href={host ? "/host" : "/dashboard/host-application"}
            className={more}
          >
            {host
              ? "Open host dashboard"
              : latest?.status === "rejected"
                ? "Update your application"
                : latest
                  ? "View application"
                  : "Become a host"}
          </Link>
        </section>
      </div>
    </>
  );
}
