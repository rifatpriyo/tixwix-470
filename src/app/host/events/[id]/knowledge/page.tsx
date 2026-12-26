import { notFound } from "next/navigation";
import { EventFrame } from "@/components/event-frame";
import { KnowledgeManager } from "@/components/knowledge-manager";
import { idSchema } from "@/lib/checkout";
import { EventRepository } from "@/repositories/events";
import { AssistantService, showsAssistant } from "@/services/assistant";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Questions and rules" };

export default async function EventKnowledge({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("host");
  const { data: id } = idSchema.safeParse((await params).id);
  if (!id || !(await showsAssistant(db))) notFound();
  const event = await new EventRepository(db).find(id);
  if (!event || event.host_id !== viewer.id) notFound();
  const entries = await new AssistantService({ db, viewer }).entries(id);
  return (
    <EventFrame event={event} current="knowledge" assistant>
      <KnowledgeManager event={id} entries={entries} />
    </EventFrame>
  );
}
