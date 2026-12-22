import Link from "next/link";
import {
  ApplicationInfo,
  ReviewHistory,
  Status,
} from "@/components/application-info";
import { PageHeader } from "@/components/page-header";
import { ReviewForm } from "@/components/review-form";
import { ReviewSplit, type QueueItem } from "@/components/review-queue";
import type { HostApplication, Review } from "@/lib/domain";
import { dhakaDate, dhakaDay, textLang } from "@/lib/events";

export const applicationQueueItem = (
  application: HostApplication,
): QueueItem => ({
  id: application.id,
  href: `/admin/host-applications/${application.id}`,
  title: application.organizer_name,
  lang: textLang(application.organizer_name),
  note: `Since ${dhakaDay(application.created_at)}`,
});

export function AdminApplicationView({
  application,
  applications,
  reviews,
  queue,
  total,
}: {
  application: HostApplication;
  /** Everything this person has sent, latest first. */
  applications: HostApplication[];
  reviews: Review[];
  queue: HostApplication[];
  total: number;
}) {
  const items = queue.map(applicationQueueItem);
  const pending = application.status === "pending";
  const others = applications.filter(({ id }) => id !== application.id);
  return (
    <>
      <PageHeader
        title={application.organizer_name}
        lang={textLang(application.organizer_name)}
        badge={<Status status={application.status} />}
        className="mb-6"
      />
      <ReviewSplit
        queue={items}
        total={total}
        current={application.id}
        all={{ href: "/admin/host-applications", label: "All applications" }}
      >
        <div className="space-y-10">
          <section aria-labelledby="application">
            <h2 id="application" className="mb-4 text-2xl">
              Application
            </h2>
            <ApplicationInfo application={application} />
          </section>
          <section aria-labelledby="reviews">
            <h2 id="reviews" className="mb-3 text-2xl">
              Earlier decisions
            </h2>
            <ReviewHistory reviews={reviews} applications={applications} />
          </section>
          {others.length > 0 && (
            <section aria-labelledby="others">
              <h2 id="others" className="mb-2 text-2xl">
                Other applications from this person
              </h2>
              <ul>
                {others.map((other) => (
                  <li key={other.id}>
                    <Link
                      href={`/admin/host-applications/${other.id}`}
                      className="text-link inline-flex min-h-11 items-center text-sm"
                    >
                      {other.organizer_name}, sent {dhakaDate(other.created_at)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!pending && (
            <section aria-labelledby="complete">
              <h2 id="complete" className="text-2xl">
                Review complete
              </h2>
              <p className="subtle mt-1">
                This application has been decided. The decision is listed above
                and cannot be changed here.
              </p>
            </section>
          )}
        </div>
        <ReviewForm
          key={application.id}
          id={application.id}
          pending={pending}
          next={items.find(({ id }) => id !== application.id) ?? null}
        />
      </ReviewSplit>
    </>
  );
}
