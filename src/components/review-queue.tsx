import Link from "next/link";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { cn } from "@/lib/utils";

export type QueueItem = {
  id: string;
  href: string;
  title: string;
  lang?: string;
  note: string;
};

/** Filters above a list, as links. */
export function Filters({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="mb-6">
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className="flex min-h-11 items-center rounded-full border border-input px-4 text-sm font-medium transition-colors hover:bg-accent aria-[current]:border-primary aria-[current]:bg-secondary aria-[current]:text-primary sm:min-h-9"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** What waits on the left, what it is about on the right. Without room for both,
    the queue is one tap away under the title. */
export function ReviewSplit({
  queue,
  total,
  current,
  all,
  children,
}: {
  queue: QueueItem[];
  total: number;
  /** The item that is open, whether or not it still waits. */
  current: string;
  /** The whole list. */
  all: { href: string; label: string };
  children: React.ReactNode;
}) {
  const list = queue.length ? (
    <ul className="divide-y border-y">
      {queue.map((item) => (
        <li key={item.id}>
          <Link
            href={item.href}
            aria-current={item.id === current ? "page" : undefined}
            className={cn(
              "block border-l-2 border-transparent px-3 py-3 transition-colors hover:bg-accent",
              "aria-[current]:border-primary aria-[current]:bg-secondary",
            )}
          >
            <span
              lang={item.lang}
              className="block text-sm font-semibold break-words"
            >
              {item.title}
            </span>
            <span className="block text-xs text-muted-foreground tabular-nums">
              {item.note}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  ) : (
    <p className="border-y py-4 text-sm text-muted-foreground">
      Nothing is waiting.
    </p>
  );
  const more = (
    <Link
      href={all.href}
      className="text-link inline-flex min-h-11 items-center text-sm"
    >
      {all.label}
    </Link>
  );
  return (
    <div className="grid items-start gap-x-10 gap-y-6 @4xl:grid-cols-[14rem_minmax(0,1fr)]">
      <nav
        aria-label="Waiting for a decision"
        className="sticky top-24 hidden max-h-[calc(100dvh-8rem)] overflow-y-auto @4xl:block"
      >
        <p className="mb-2 text-sm text-muted-foreground">
          {total} waiting, oldest first
        </p>
        {list}
        {more}
      </nav>
      <details className="group @4xl:hidden">
        <summary className="flex min-h-11 items-center justify-between rounded-md border border-input px-4 text-sm font-medium">
          {total} waiting
          <ChevronDownIcon
            aria-hidden
            className="transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="pt-3">
          {list}
          {more}
        </div>
      </details>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
