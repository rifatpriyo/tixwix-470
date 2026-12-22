import Link from "next/link";
import { ApplicationForm } from "@/components/application-form";
import {
  ApplicationInfo,
  ReviewHistory,
  Status,
} from "@/components/application-info";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { HostApplication, Review } from "@/lib/domain";

export function HostApplicationView({
  email,
  approved,
  application,
  applications,
  reviews,
}: {
  email: string;
  approved: boolean;
  /** The latest one. */
  application: HostApplication | null;
  applications: HostApplication[];
  reviews: Review[];
}) {
  const pending = application?.status === "pending";
  return (
    <>
      <PageHeader
        title={approved ? "You’re an approved host." : "Become a host."}
        badge={application && <Status status={application.status} />}
      >
        <p>
          {approved
            ? "You can publish events and check in tickets. You can still buy tickets with this account."
            : pending
              ? "We read every application. The decision appears on this page."
              : "Tell us who you are and what you plan to put on. An administrator reads it before you can sell tickets."}
        </p>
      </PageHeader>
      <div className="grid items-start gap-x-12 gap-y-10 @3xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section>
          {approved ? (
            <>
              <h2 className="mb-5 text-2xl">Approved organizer</h2>
              {application && <ApplicationInfo application={application} />}
              <Link href="/host" className={`${buttonVariants()} mt-7`}>
                Open host dashboard
              </Link>
            </>
          ) : pending ? (
            <>
              <h2 className="mb-2 text-2xl">Your application is in review.</h2>
              <p className="mb-6 text-sm text-muted-foreground">
                You can send another one only after this one has been decided.
              </p>
              <ApplicationInfo application={application} />
            </>
          ) : (
            <>
              {application?.status === "rejected" && (
                <Notice tone="warning" className="mb-7">
                  <h2 className="text-base">A few changes are needed</h2>
                  <p className="whitespace-pre-wrap">{application.feedback}</p>
                </Notice>
              )}
              <h2 className="mb-5 text-2xl">
                {application ? "Update your details" : "Organizer details"}
              </h2>
              <ApplicationForm previous={application} email={email} />
            </>
          )}
        </section>
        <aside>
          <h2 className="mb-4 text-2xl">Review history</h2>
          <ReviewHistory reviews={reviews} applications={applications} />
          {reviews.length > 0 && !approved && (
            <p className="subtle mt-4">
              Earlier decisions stay here when you send a corrected application.
            </p>
          )}
        </aside>
      </div>
    </>
  );
}
