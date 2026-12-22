import { EventEditor } from "@/components/event-editor";
import { PageHeader } from "@/components/page-header";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Create event" };

export default async function CreateEvent() {
  const { viewer } = await protectedPage("host");
  return (
    <>
      <PageHeader
        title="Create event"
        back={{ href: "/host", label: "All my events" }}
      >
        <p>A draft can be saved at any point, even with only a title.</p>
      </PageHeader>
      <EventEditor owner={viewer.id} />
    </>
  );
}
