import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { WaitlistCard } from "@/components/waitlist";
import type { WaitlistEntry } from "@/lib/post-purchase";

export function WaitlistView({
  entries,
  single = false,
  page = 1,
  more = false,
}: {
  entries: WaitlistEntry[];
  /** Opened from a notification about one entry. */
  single?: boolean;
  page?: number;
  more?: boolean;
}) {
  const link = "text-link inline-flex min-h-11 items-center";
  return (
    <div className="page max-w-4xl">
      <Link
        className="text-link"
        href={single ? "/dashboard/waitlist" : "/dashboard"}
      >
        {single ? "All waitlist entries" : "My account"}
      </Link>
      <h1 className="page-title mt-4">My waitlist</h1>
      {entries.length ? (
        <div className="mt-8 grid gap-5">
          {entries.map((entry) => (
            <WaitlistCard key={entry.id} entry={entry} />
          ))}
        </div>
      ) : (
        <EmptyState
          className="mt-8"
          title={
            single
              ? "This waitlist entry is unavailable"
              : page > 1
                ? "No entries on this page"
                : "You are not on a waitlist"
          }
          description={
            single
              ? undefined
              : "When an event is sold out, you can join its waitlist from the event page."
          }
        >
          <Link href="/events" className={buttonVariants()}>
            Explore events
          </Link>
        </EmptyState>
      )}
      {(page > 1 || more) && !single && (
        <nav className="mt-6 flex gap-6" aria-label="Waitlist pages">
          {page > 1 && (
            <Link className={link} href={`?page=${page - 1}`}>
              Previous page
            </Link>
          )}
          {more && (
            <Link className={link} href={`?page=${page + 1}`}>
              Next page
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
