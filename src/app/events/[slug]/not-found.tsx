import { EventUnavailable } from "@/components/screens/event-unavailable-view";
import { pageContext } from "@/services/context";

export default async function UnavailableEvent() {
  const context = await pageContext();
  return <EventUnavailable email={context?.viewer.email ?? null} />;
}
