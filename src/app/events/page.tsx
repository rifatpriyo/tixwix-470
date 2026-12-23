import { catalogueSchema } from "@/lib/event-schemas";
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
    full_filters: false,
  };
  let error = !parsed.success
    ? "Check your filters: use a valid date, category and price range."
    : "";
  if (supabaseConfigured()) {
    try {
      // Asked even with invalid filters: it also says which controls to show.
      result = await publicEvents().catalogue(filters);
    } catch {
      error ||=
        "The event catalogue is temporarily unavailable. Please try again.";
    }
  } else error = "The event catalogue is not connected yet.";
  return (
    <ExploreView
      params={params}
      filters={filters}
      result={result}
      error={error}
    />
  );
}
