import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { ReviewCases } from "@/components/review-cases";
import { Filters } from "@/components/review-queue";
import { EmptyState } from "@/components/ui/empty-state";
import type { CaseList, RatingCase } from "@/lib/ratings";

const lists = {
  waiting: {
    label: "Waiting",
    title: "Nothing is waiting",
    about:
      "Reviews that somebody reported, and hidden ones that their author changed.",
  },
  hidden: {
    label: "Hidden",
    title: "Nothing is hidden",
    about: "Reviews that only their author can read.",
  },
} satisfies Record<CaseList, object>;
const href = (list: CaseList, page = 1) => {
  const query = new URLSearchParams({
    ...(list === "hidden" && { list }),
    ...(page > 1 && { page: String(page) }),
  }).toString();
  return `/admin/reviews${query && `?${query}`}`;
};

export function AdminReviewsView({
  cases,
  list,
  page = 1,
  more = false,
}: {
  /** Null where the database knows no reviews yet. */
  cases: RatingCase[] | null;
  list: CaseList;
  page?: number;
  more?: boolean;
}) {
  const { title, about } = lists[list];
  return (
    <>
      <PageHeader title="Reported reviews">{about}</PageHeader>
      <Filters
        label="Reviews to show"
        items={(Object.keys(lists) as CaseList[]).map((name) => ({
          href: href(name),
          label: lists[name].label,
          current: name === list,
        }))}
      />
      {cases ? (
        <>
          <ReviewCases key={list} cases={cases} />
          {!cases.length && (
            <EmptyState
              title={page > 1 ? "Nothing on this page" : title}
              description="Reviews are written by people whose ticket was used at the door."
            />
          )}
        </>
      ) : (
        <EmptyState
          title="Reviews are not ready on this site yet"
          description="They will be added here later. Events and tickets are not affected."
        />
      )}
      <Pages
        label="Review pages"
        page={page}
        more={more}
        href={(to) => href(list, to)}
      />
    </>
  );
}
