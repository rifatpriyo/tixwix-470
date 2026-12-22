import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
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
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="My waitlist"
        back={
          single
            ? { href: "/dashboard/waitlist", label: "All waitlist entries" }
            : undefined
        }
      />
      {entries.length ? (
        <div className="grid gap-4">
          {entries.map((entry) => (
            <WaitlistCard key={entry.id} entry={entry} />
          ))}
        </div>
      ) : (
        <EmptyState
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
      {!single && (
        <Pages
          label="Waitlist pages"
          page={page}
          more={more}
          href={(to) => `?page=${to}`}
        />
      )}
    </div>
  );
}
