import { HomeView } from "@/components/screens/home-view";
import { supabaseConfigured } from "@/lib/config";
import { catalogueSchema } from "@/lib/event-schemas";
import { type EventDetail } from "@/lib/events";
import { publicEvents } from "@/services/events";
export const dynamic = "force-dynamic";

export default async function Home() {
  let events: EventDetail[] = [];
  let seated: string[] = [];
  let fullSearch = false;
  let failed = false;
  if (supabaseConfigured()) {
    const repository = publicEvents();
    try {
      const result = await repository.catalogue(catalogueSchema.parse({}));
      events = result.events;
      fullSearch = result.full_filters;
      seated = [...(await repository.seated(events.map(({ id }) => id)))];
    } catch {
      failed = true;
    }
  }
  return (
    <HomeView
      events={events}
      seated={seated}
      fullSearch={fullSearch}
      failed={failed}
    />
  );
}
