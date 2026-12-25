import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { ReviewLists } from "@/components/rate-event";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { Visit } from "@/lib/ratings";

export function MyReviewsView({
  visits,
  name,
  page = 1,
  more = false,
}: {
  /** One page of events that they went to. Null where the database knows no
      reviews yet. */
  visits: Visit[] | null;
  /** What everybody reads beside a review. */
  name: string | null;
  page?: number;
  more?: boolean;
}) {
  return (
    <>
      <PageHeader title="My reviews" />
      {!visits ? (
        <EmptyState
          title="Reviews are not ready on this site yet"
          description="Your tickets are not affected."
        />
      ) : visits.length ? (
        <ReviewLists visits={visits} name={name} />
      ) : (
        <EmptyState
          title={page > 1 ? "Nothing on this page" : "Nothing to review yet"}
          description="When an event is over and your ticket was checked in at the door, you can say here how it was."
        >
          <Link href="/dashboard/tickets" className={buttonVariants()}>
            My tickets
          </Link>
        </EmptyState>
      )}
      <Pages
        label="Review pages"
        page={page}
        more={more}
        href={(to) => `?page=${to}`}
      />
    </>
  );
}
