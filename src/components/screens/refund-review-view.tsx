import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import {
  LegacyPolicyReview,
  OverallRefundReview,
} from "@/components/post-purchase-review";
import { RecordTable } from "@/components/ui/record-table";
import { pageSize } from "@/lib/checkout";
import { dhakaDate } from "@/lib/events";
import type { EmailFailure, ReviewQueues } from "@/lib/post-purchase";

function Queue({
  id,
  title,
  about,
  empty,
  children,
}: {
  id: string;
  title: string;
  about: string;
  empty: string | false;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-2xl">
        {title}
      </h2>
      <p className="subtle mt-1 mb-4 max-w-prose">{about}</p>
      {empty ? (
        <p className="border-y py-4 text-sm">{empty}</p>
      ) : (
        <div className="grid gap-4">{children}</div>
      )}
    </section>
  );
}

function Failures({ label, rows }: { label: string; rows: EmailFailure[] }) {
  return (
    <RecordTable
      label={label}
      rows={rows.slice(0, pageSize)}
      rowKey={({ id }) => id}
      columns={[
        {
          name: "Kind",
          cell: ({ kind }) => (
            <span className="font-medium capitalize">
              {kind.replaceAll("_", " ")}
            </span>
          ),
        },
        {
          name: "Given up (Asia/Dhaka)",
          cell: ({ completed_at }) => dhakaDate(completed_at),
        },
        {
          name: "Attempts",
          end: true,
          cell: ({ attempts }) => attempts,
        },
        {
          name: "Error",
          cell: ({ error_code }) => error_code ?? "Not recorded",
        },
        {
          name: "Reference",
          cell: ({ id }) => (
            <span className="font-mono text-xs break-all">{id}</span>
          ),
        },
      ]}
    />
  );
}

export function RefundReviewView({
  review,
  page = 1,
}: {
  review: ReviewQueues;
  page?: number;
}) {
  const { refunds, legacy_reviews, notification_failures, email_failures } =
    review;
  return (
    <>
      <PageHeader title="Refunds and notifications" />
      <div className="space-y-12">
        <Queue
          id="refunds"
          title="Refunds without a clear result"
          about="Check with the provider what happened, then record it. The customer sees the result."
          empty={!refunds.length && "No open refunds on this page."}
        >
          {refunds.slice(0, pageSize).map((refund) => (
            <OverallRefundReview key={refund.id} refund={refund} />
          ))}
        </Queue>
        <Queue
          id="legacy"
          title="Purchases without a refund policy"
          about="These were bought before policies were recorded. Decide which terms apply."
          empty={
            !legacy_reviews.length && "No pending policy reviews on this page."
          }
        >
          {legacy_reviews.slice(0, pageSize).map((item) => (
            <LegacyPolicyReview key={item.booking_id} review={item} />
          ))}
        </Queue>
        <Queue
          id="failures"
          title="Notifications that were not delivered"
          about="Every attempt failed. The customer has not been told."
          empty={
            !notification_failures.length &&
            "No failed notifications on this page."
          }
        >
          <Failures label="Failed notifications" rows={notification_failures} />
        </Queue>
        {email_failures && (
          <Queue
            id="emails"
            title="Emails that were not sent"
            about="The notice is in the customer’s inbox on TixWix, but its email did not go out."
            empty={!email_failures.length && "No failed emails on this page."}
          >
            <Failures label="Failed emails" rows={email_failures} />
          </Queue>
        )}
      </div>
      <Pages
        label="Review pages"
        page={page}
        more={Object.values(review).some((list) => list.length > pageSize)}
        href={(to) => `?page=${to}`}
      />
    </>
  );
}
