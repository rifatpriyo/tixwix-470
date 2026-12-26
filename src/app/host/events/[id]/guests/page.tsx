import { notFound } from "next/navigation";
import { GuestsView } from "@/components/screens/guests-view";
import { idSchema, pageSchema, pageSize } from "@/lib/checkout";
import { EventRepository } from "@/repositories/events";
import { GuestRepository } from "@/repositories/guests";
import { showsAssistant } from "@/services/assistant";
import { protectedPage } from "@/services/context";
import { GuestService } from "@/services/guests";

export const metadata = { title: "Guests" };

export default async function EventGuests({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage("host");
  const { data: id } = idSchema.safeParse((await params).id);
  if (!id) notFound();
  const event = await new EventRepository(db).find(id);
  // Without a visibility the database knows no private events.
  if (!event?.visibility || event.host_id !== viewer.id) notFound();
  const assistant = await showsAssistant(db);
  if (event.visibility === "public")
    return <GuestsView event={event} list={null} assistant={assistant} />;
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const list = await new GuestService(new GuestRepository(db), viewer).list(
    id,
    page,
  );
  return (
    <GuestsView
      event={event}
      list={{ ...list, guests: list.guests.slice(0, pageSize) }}
      page={page}
      assistant={assistant}
      more={list.guests.length > pageSize}
    />
  );
}
