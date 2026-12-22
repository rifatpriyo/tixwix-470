import Link from "next/link";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import { Status } from "@/components/application-info";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { Filters } from "@/components/review-queue";
import { EmptyState } from "@/components/ui/empty-state";
import type { ApplicationStatus, HostApplication } from "@/lib/domain";
import { dhakaDate, textLang } from "@/lib/events";

const filters: { status: ApplicationStatus | "all"; label: string }[] = [
  { status: "pending", label: "To review" },
  { status: "approved", label: "Approved" },
  { status: "rejected", label: "Sent back" },
  { status: "all", label: "All" },
];

export function AdminApplicationsView({
  applications,
  total,
  status,
  page = 1,
}: {
  applications: HostApplication[];
  total: number;
  status: ApplicationStatus | "all";
  page?: number;
}) {
  const waiting = status === "pending";
  return (
    <>
      <PageHeader title="Review applications" />
      <Filters
        label="Filter applications by status"
        items={filters.map((filter) => ({
          href:
            filter.status === "pending"
              ? "/admin/host-applications"
              : `/admin/host-applications?status=${filter.status}`,
          label: filter.label,
          current: filter.status === status,
        }))}
      />
      {applications.length ? (
        <>
          <p className="subtle mb-2">
            {total === 1 ? "1 application" : `${total} applications`}
            {waiting && ", oldest first"}
          </p>
          <ul className="divide-y border-y">
            {applications.map((application) => (
              <li
                key={application.id}
                className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 transition-colors hover:bg-accent sm:px-2"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <h2
                    lang={textLang(application.organizer_name)}
                    className="text-lg break-words"
                  >
                    <Link
                      href={`/admin/host-applications/${application.id}`}
                      className="after:absolute after:inset-0"
                    >
                      {application.organizer_name}
                    </Link>
                  </h2>
                  <p className="subtle break-words">
                    {application.contact_email}
                  </p>
                </div>
                <p className="text-sm text-muted-foreground tabular-nums">
                  Sent {dhakaDate(application.created_at)}
                </p>
                {status === "all" && <Status status={application.status} />}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          icon={<CheckCircledIcon />}
          title={
            waiting ? "Nothing to review" : "No applications with this status"
          }
          description={
            waiting
              ? "Applications appear here when somebody wants to become a host."
              : undefined
          }
        />
      )}
      <Pages
        label="Application list pages"
        page={page}
        more={page * 20 < total}
        href={(to) => `/admin/host-applications?status=${status}&page=${to}`}
      />
    </>
  );
}
