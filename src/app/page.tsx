import { HomeView } from "@/components/screens/home-view";
import { supabaseConfigured } from "@/lib/config";
import { catalogueSchema, type EventDetail } from "@/lib/events";
import { pageContext } from "@/services/context";
import { publicEvents } from "@/services/events";
export const dynamic = "force-dynamic";

export default async function Home() {
  const context = await pageContext();
  let events: EventDetail[] = [];
  let failed = false;
  if (supabaseConfigured()) {
    try {
      events = (
        await publicEvents().catalogue(catalogueSchema.parse({}))
      ).events.slice(0, 3);
    } catch {
      failed = true;
    }
  }
  return <HomeView signedIn={!!context} events={events} failed={failed} />;
}
