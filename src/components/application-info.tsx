import type { ApplicationStatus, HostApplication, Review } from "@/lib/domain";
import { Badge } from "@/components/ui/badge";
export function Status({ status }: { status: ApplicationStatus }) {
  return (
    <Badge
      variant={
        status === "approved"
          ? "success"
          : status === "rejected"
            ? "warning"
            : "secondary"
      }
    >
      {status === "pending"
        ? "Awaiting review"
        : status === "approved"
          ? "Approved"
          : "Changes requested"}
    </Badge>
  );
}
export function date(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}
export function ApplicationInfo({
  application,
}: {
  application: HostApplication;
}) {
  return (
    <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
      {[
        ["Organizer", application.organizer_name],
        ["Submitted (Asia/Dhaka)", date(application.created_at)],
        ["Contact email", application.contact_email],
        ["Contact phone", application.contact_phone],
      ].map(([label, value]) => (
        <div key={label}>
          <dt className="subtle">{label}</dt>
          <dd className="mt-0.5 break-words font-medium">{value}</dd>
        </div>
      ))}
      <div className="sm:col-span-2">
        <dt className="subtle">About the organizer and events</dt>
        <dd className="mt-0.5 max-w-prose whitespace-pre-wrap break-words leading-relaxed">
          {application.description}
        </dd>
      </div>
    </dl>
  );
}
export function ReviewHistory({
  reviews,
  applications,
}: {
  reviews: Review[];
  applications: HostApplication[];
}) {
  if (!reviews.length) return <p className="subtle">No decisions yet.</p>;
  return (
    <ol className="divide-y border-y">
      {reviews.map((review) => (
        <li key={review.id} className="space-y-1.5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Status status={review.decision} />
            <time className="subtle" dateTime={review.created_at}>
              {date(review.created_at)}
            </time>
          </div>
          <p className="text-sm font-medium">
            {applications.find((a) => a.id === review.application_id)
              ?.organizer_name ?? "Application"}
          </p>
          {review.feedback && (
            <p className="whitespace-pre-wrap break-words text-sm">
              {review.feedback}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
