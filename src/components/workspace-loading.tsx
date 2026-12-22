import { Skeleton } from "@/components/ui/skeleton";

/** The menu beside it is already there, so this stands only for the page. */
export default function WorkspaceLoading() {
  return (
    <div role="status">
      <span className="sr-only">Loading your page…</span>
      <Skeleton className="mb-8 h-10 w-72 max-w-full" />
      <div className="space-y-3">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-20" />
        ))}
      </div>
    </div>
  );
}
