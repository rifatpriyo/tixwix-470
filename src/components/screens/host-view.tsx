import Link from "next/link";
import { PlusIcon } from "@radix-ui/react-icons";
import { EventPoster } from "@/components/event-poster";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { HostProfile } from "@/lib/domain";
import {
  draftValues,
  hostGroups,
  missingFields,
  nextStep,
} from "@/lib/event-draft";
import {
  dhakaDate,
  dhakaDay,
  dhakaTime,
  textLang,
  type EventDetail,
  type EventStatus,
} from "@/lib/events";
import type { HostGroup } from "@/services/host-home";

/** What to know about an event before doing something with it. */
function About({ event, feedback }: { event: EventDetail; feedback?: string }) {
  if (event.status === "changes_requested")
    return feedback ? (
      <p
        lang={textLang(feedback)}
        className="text-sm whitespace-pre-wrap break-words"
      >
        Review feedback: {feedback}
      </p>
    ) : null;
  if (event.status === "draft") {
    const left = missingFields(draftValues(event))
      .flatMap(({ missing }) => missing)
      .map(({ label }, index) => (index ? label.toLowerCase() : label));
    return (
      <p className="subtle">
        {left.length
          ? `Still empty: ${left.slice(0, 3).join(", ")}${left.length > 3 ? ` and ${left.length - 3} more` : ""}`
          : "Everything needed is filled in."}
      </p>
    );
  }
  if (event.status === "pending_review")
    return (
      <p className="subtle tabular-nums">
        Submitted {dhakaDate(event.updated_at)} (Asia/Dhaka)
      </p>
    );
  const open = event.sessions.filter(({ canceled_at }) => !canceled_at).length;
  return (
    <p className="subtle tabular-nums">
      {event.next_session
        ? `Next: ${dhakaDay(event.next_session)}, ${dhakaTime(event.next_session)}${open > 1 ? `. ${open} sessions in all` : ""}`
        : "Every session is over."}
    </p>
  );
}

function Row({
  event,
  feedback,
  now,
}: {
  event: EventDetail;
  feedback?: string;
  now: number;
}) {
  const step = nextStep(event, now);
  const title = event.title || "Untitled draft";
  return (
    <article className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
      <EventPoster
        event={event}
        sizes="56px"
        className="w-12 shrink-0 self-start rounded-md sm:w-14"
      />
      <div className="min-w-0 flex-1 basis-52 space-y-1">
        <h3 lang={textLang(event.title)} className="text-lg break-words">
          <Link
            href={`/host/events/${event.id}`}
            className="decoration-2 underline-offset-4 hover:underline"
          >
            {title}
          </Link>
        </h3>
        <About event={event} feedback={feedback} />
      </div>
      <Link
        href={step.href}
        className={buttonVariants({
          // Filled only where something waits for the host.
          variant:
            event.status === "changes_requested" ||
            step.href.startsWith("/check-in")
              ? "default"
              : "outline",
          className: "max-sm:w-full",
        })}
      >
        {step.label}
        <span className="sr-only"> for {title}</span>
      </Link>
    </article>
  );
}

const latest = (event: EventDetail) =>
  event.next_session ? Date.parse(event.next_session) : Infinity;

export function HostView({
  groups,
  host,
  only = null,
  page = 1,
  now,
}: {
  groups: HostGroup[];
  host: Omit<HostProfile, "user_id" | "application_id"> | null;
  /** One group on its own, in pages. */
  only?: EventStatus | null;
  page?: number;
  now: number;
}) {
  const shown = groups.filter(({ events }) => events.length || only);
  const create = (
    <Link href="/host/events/new" className={buttonVariants()}>
      <PlusIcon aria-hidden />
      Create event
    </Link>
  );
  return (
    <>
      <PageHeader
        title="Host dashboard"
        actions={create}
        back={only ? { href: "/host", label: "All my events" } : undefined}
      />
      {shown.length ? (
        <div className="space-y-10">
          {shown.map(({ status, events, total, feedback }) => {
            const { title, about } = hostGroups.find(
              (group) => group.status === status,
            )!;
            const rows =
              status === "published"
                ? events.toSorted((a, b) => latest(a) - latest(b))
                : events;
            return (
              <section key={status} aria-labelledby={status}>
                <h2 id={status} className="text-2xl">
                  {title}{" "}
                  <span className="font-sans text-base font-normal text-muted-foreground tabular-nums">
                    {total}
                  </span>
                </h2>
                <p className="subtle mt-0.5 mb-2">{about}</p>
                {rows.length ? (
                  <div className="divide-y border-y">
                    {rows.map((event) => (
                      <Row
                        key={event.id}
                        event={event}
                        feedback={feedback[event.id]}
                        now={now}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="border-y py-5 text-sm">
                    No events here at the moment.
                  </p>
                )}
                {only ? (
                  <Pages
                    label="Event list pages"
                    page={page}
                    more={page * 20 < total}
                    href={(to) => `/host?status=${status}&page=${to}`}
                  />
                ) : (
                  total > events.length && (
                    <Link
                      href={`/host?status=${status}`}
                      className="text-link mt-2 inline-flex min-h-11 items-center text-sm"
                    >
                      Show all {total}
                    </Link>
                  )
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={<PlusIcon />}
          title="Your first event starts as a draft"
          description="Only you see a draft. Fill it in at your own pace, then submit it. It goes on sale once an administrator approves it."
        >
          <Link href="/host/events/new" className={buttonVariants()}>
            Start a draft
          </Link>
        </EmptyState>
      )}
      {!only && (
        <section aria-labelledby="organizer" className="mt-14 border-t pt-8">
          <h2 id="organizer" className="mb-4 text-2xl">
            Organizer details
          </h2>
          {host ? (
            <dl className="grid gap-x-8 gap-y-5 @lg:grid-cols-2 @3xl:grid-cols-4">
              {[
                ["Name", host.organizer_name],
                ["Contact email", host.contact_email],
                ["Phone", host.contact_phone],
                ["Approved (Asia/Dhaka)", dhakaDate(host.approved_at)],
              ].map(([name, value]) => (
                <div key={name} className="min-w-0">
                  <dt className="subtle">{name}</dt>
                  <dd className="mt-0.5 font-medium break-words">{value}</dd>
                </div>
              ))}
              <div className="@lg:col-span-full">
                <dt className="subtle">About your organization</dt>
                <dd className="mt-0.5 max-w-prose whitespace-pre-wrap break-words">
                  {host.description}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm">
              We couldn’t find your organizer details. Ask the project
              administrator to check your account.
            </p>
          )}
        </section>
      )}
    </>
  );
}
