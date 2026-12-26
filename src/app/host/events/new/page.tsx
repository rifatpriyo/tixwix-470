import { EventEditor } from "@/components/event-editor";
import { PageHeader } from "@/components/page-header";
import { EventRepository } from "@/repositories/events";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Create event" };

export default async function CreateEvent() {
  const { db, viewer } = await protectedPage("host");
  const repository = new EventRepository(db);
  const [secret, lists] = await Promise.all([
    repository.knowsPrivate(),
    repository.knowsLists(),
  ]);
  return (
    <>
      <PageHeader
        title="Create event"
        back={{ href: "/host", label: "All my events" }}
      >
        <p>A draft can be saved at any point, even with only a title.</p>
      </PageHeader>
      <EventEditor
        owner={viewer.id}
        first={secret ? "public" : undefined}
        lists={lists}
      />
    </>
  );
}
