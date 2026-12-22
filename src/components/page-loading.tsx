import { Skeleton } from "@/components/ui/skeleton";
/** For private pages. Public ones must not have a loading.tsx: its placeholder
    is all a visitor without JavaScript would see, and an unknown event would
    answer 200 instead of 404. */
export default function PageLoading() {
  return (
    <div className="page" role="status">
      <span className="sr-only">Loading your page…</span>
      <Skeleton className="mb-4 h-12 w-72 max-w-full" />
      <Skeleton className="mb-10 h-5 w-96 max-w-full" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((card) => (
          <div key={card} className="space-y-4 rounded-xl border p-5">
            <Skeleton className="aspect-[16/10]" />
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
