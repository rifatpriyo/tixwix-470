import Link from "next/link";
import { Cross2Icon } from "@radix-ui/react-icons";
import { EventCards } from "@/components/event-card";
import { ExploreFilters } from "@/components/explore-filters";
import { LinkPending } from "@/components/link-pending";
import { Notice } from "@/components/ui/notice";
import {
  activeFilters,
  catalogueHref,
  dateRange,
  needsFullSearch,
  quickDates,
} from "@/lib/catalogue";
import type { CatalogueFilters, EventDetail } from "@/lib/events";
import { cn } from "@/lib/utils";

const sorts = {
  soonest: "Soonest",
  price: "Lowest price",
  newest: "Newly added",
} as const;
const pill =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-input px-4 text-sm font-medium transition-colors hover:bg-accent";

export function ExploreView({
  path = "/events",
  params,
  filters,
  result,
  error,
}: {
  path?: string;
  /** What the visitor typed, kept even when it is not valid. */
  params: Record<string, string | undefined>;
  filters: CatalogueFilters;
  result: { events: EventDetail[]; total: number; full_filters: boolean };
  error: string;
}) {
  const full = result.full_filters;
  const href = (changes: Partial<CatalogueFilters>) =>
    catalogueHref(path, filters, changes);
  const chips = activeFilters(filters);
  const pages = Math.ceil(result.total / 12);
  const dates = Object.entries(quickDates).filter(
    // The older search only knows single days.
    ([when]) => full || when === "today",
  ) as [keyof typeof quickDates, string][];
  return (
    <div className="page">
      <h1 className="page-title">Explore events</h1>
      <nav aria-label="Quick dates" className="mt-6 mb-4">
        <ul className="flex flex-wrap gap-2">
          {dates.map(([when, label]) => {
            const chosen = !filters.date && filters.when === when;
            return (
              <li key={when}>
                <Link
                  href={href({ date: "", when: chosen ? "" : when })}
                  aria-current={chosen ? "true" : undefined}
                  className={cn(
                    pill,
                    chosen &&
                      "border-primary bg-primary text-primary-foreground hover:bg-primary-hover",
                  )}
                >
                  {label}
                  <LinkPending />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <ExploreFilters
        path={path}
        params={params}
        full={full}
        active={chips.length}
      />
      {error ? (
        <Notice tone="warning" role="alert" className="mt-6">
          {error}{" "}
          <Link href={path} className="text-link">
            Clear filters
          </Link>
        </Notice>
      ) : (
        <>
          {!full && needsFullSearch(filters) && (
            <Notice className="mt-6">
              Filtering by price, availability or a range of days is not
              switched on yet, so those filters were left out.
            </Notice>
          )}
          {chips.length > 0 && (
            <ul
              aria-label="Active filters"
              className="mt-4 flex flex-wrap items-center gap-2"
            >
              {chips.map(({ name, value, without }) => (
                <li key={name}>
                  <Link
                    href={href(without)}
                    className={cn(pill, "bg-secondary pr-3")}
                  >
                    <span className="sr-only">
                      Remove {name.toLowerCase()} filter:{" "}
                    </span>
                    {value}
                    <Cross2Icon aria-hidden />
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href={path}
                  className="text-link inline-flex min-h-11 items-center px-2 text-sm"
                >
                  Clear filters
                </Link>
              </li>
            </ul>
          )}
          <div className="mt-8 mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <p role="status" className="text-sm text-muted-foreground">
              {result.total} {result.total === 1 ? "event" : "events"}. Times
              are in Dhaka.
            </p>
            {full && result.total > 1 && (
              <nav aria-label="Sort events">
                <ul className="flex gap-x-5 text-sm">
                  {Object.entries(sorts).map(([sort, label]) => (
                    <li key={sort}>
                      <Link
                        href={href({ sort: sort as keyof typeof sorts })}
                        aria-current={
                          filters.sort === sort ? "true" : undefined
                        }
                        className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground decoration-primary decoration-2 underline-offset-8 hover:text-foreground aria-[current]:font-semibold aria-[current]:text-foreground aria-[current]:underline"
                      >
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
          <EventCards
            events={result.events}
            range={dateRange(filters)}
            first={4}
          />
          {pages > 1 && (
            <nav
              aria-label="Catalogue pagination"
              className="mt-10 flex items-center justify-center gap-4"
            >
              {filters.page > 1 && (
                <Link href={href({ page: filters.page - 1 })} className={pill}>
                  Previous
                </Link>
              )}
              <span className="text-sm text-muted-foreground tabular-nums">
                Page {filters.page} of {pages}
              </span>
              {filters.page < pages && (
                <Link href={href({ page: filters.page + 1 })} className={pill}>
                  Next
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
