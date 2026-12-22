import Link from "next/link";
import { EventCards } from "@/components/event-info";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import {
  categories,
  type CatalogueFilters,
  type EventDetail,
} from "@/lib/events";

export function ExploreView({
  params,
  filters,
  result,
  error,
}: {
  /** What the visitor typed, kept even when it is not valid. */
  params: Record<string, string | undefined>;
  filters: CatalogueFilters;
  result: { events: EventDetail[]; total: number };
  error: string;
}) {
  const pageLink = (page: number) =>
    `/events?${new URLSearchParams({ ...filters, page: String(page) })}`;
  return (
    <div className="page">
      <h1 className="page-title">Explore events</h1>
      <form className="panel my-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field
          name="q"
          label="Search by title"
          defaultValue={params.q ?? ""}
          maxLength={160}
        />
        <div className="space-y-2">
          <Label htmlFor="category">Category</Label>
          <Select
            id="category"
            name="category"
            defaultValue={params.category ?? ""}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
        <Field
          name="location"
          label="Location (city)"
          defaultValue={params.location ?? ""}
          maxLength={100}
        />
        <Field
          name="date"
          label="Date (Asia/Dhaka)"
          type="date"
          defaultValue={params.date ?? ""}
        />
        <div className="flex items-center gap-4 sm:col-span-2 lg:col-span-4">
          <Button type="submit">Search events</Button>
          <Link href="/events" className="text-link">
            Clear filters
          </Link>
        </div>
      </form>
      {error ? (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
      ) : (
        <>
          <p className="mb-5 subtle">
            {result.total} {result.total === 1 ? "event" : "events"} · Upcoming
            sessions first · Times in Dhaka
          </p>
          <EventCards events={result.events} />
          <nav aria-label="Catalogue pagination" className="mt-8 flex gap-6">
            {filters.page > 1 && (
              <Link href={pageLink(filters.page - 1)} className="text-link">
                Previous
              </Link>
            )}
            <span>Page {filters.page}</span>
            {filters.page * 12 < result.total && (
              <Link href={pageLink(filters.page + 1)} className="text-link">
                Next
              </Link>
            )}
          </nav>
        </>
      )}
    </div>
  );
}
