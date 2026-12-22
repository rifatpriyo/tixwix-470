import { catalogueSchema } from "@/lib/events";
import { publicEvents } from "@/services/events";
import { supabaseConfigured } from "@/lib/config";
import { ExploreView } from "@/components/screens/explore-view";
export const dynamic = "force-dynamic";
export const metadata = { title: "Explore events" };
export default async function Events({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const parsed = catalogueSchema.safeParse(params);
  const filters = parsed.success ? parsed.data : catalogueSchema.parse({});
  let result = {
    events: [] as Awaited<
      ReturnType<ReturnType<typeof publicEvents>["catalogue"]>
    >["events"],
    total: 0,
    page: filters.page,
    pageSize: 12,
  };
  let error = !parsed.success
    ? "Check your filters: use a valid date, category and page number."
    : "";
  if (parsed.success && supabaseConfigured()) {
    try {
      result = await publicEvents().catalogue(filters);
    } catch {
      error =
        "The event catalogue is temporarily unavailable. Please try again.";
    }
  } else if (!supabaseConfigured())
    error = "The event catalogue is not connected yet.";
  return (
    <ExploreView
      params={params}
      filters={filters}
      result={result}
      error={error}
    />
  );
}
