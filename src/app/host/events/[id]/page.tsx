import { notFound } from "next/navigation";
import { EventEditor } from "@/components/event-editor";
import { EventFrame } from "@/components/event-frame";
import { EventHistory } from "@/components/event-history";
import { BasicSeating } from "@/components/seating-basic";
import { SeatingEditor } from "@/components/seating-editor";
import { Notice } from "@/components/ui/notice";
import { idSchema } from "@/lib/checkout";
import { layoutOf } from "@/lib/event-draft";
import { textLang } from "@/lib/events";
import { EventRepository } from "@/repositories/events";
import { ReservationRepository } from "@/repositories/reservations";
import { showsAssistant } from "@/services/assistant";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Edit event" };

export default async function EditEvent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { db, viewer } = await protectedPage("host");
  const { data: id } = idSchema.safeParse((await params).id);
  if (!id) notFound();
  const repository = new EventRepository(db);
  const event = await repository.find(id);
  if (!event || event.host_id !== viewer.id) notFound();
  const halls = new ReservationRepository(db);
  const [reviews, category, hall] = await Promise.all([
    repository.history(id),
    repository.numberedCategory(id),
    halls.layout(id),
  ]);
  // Without sections the database tells the seats of live events only.
  const session = event.sessions.find(({ canceled_at }) => !canceled_at);
  const layout =
    !hall && category && session && event.status === "published"
      ? await halls
          .availability(session.id)
          .then(({ seats }) => layoutOf(seats))
          .catch(() => null)
      : null;
  const [first] = hall?.categories ?? [];
  const feedback =
    event.status === "changes_requested" &&
    reviews.find((review) => review.feedback)?.feedback;
  return (
    <EventFrame
      event={event}
      current="details"
      assistant={await showsAssistant(db)}
    >
      {feedback && (
        <Notice tone="warning" className="mb-8">
          <h2 className="text-base">Changes requested</h2>
          <p lang={textLang(feedback)} className="whitespace-pre-wrap">
            {feedback}
          </p>
        </Notice>
      )}
      <EventEditor
        key={event.id}
        event={event}
        owner={viewer.id}
        seats={first?.kind === "numbered" ? first.capacity : null}
      >
        {hall ? (
          <SeatingEditor event={event} saved={hall} owner={viewer.id} />
        ) : (
          <BasicSeating
            event={event}
            current={category ? { category, layout } : null}
          />
        )}
      </EventEditor>
      <div className="mt-14 max-w-2xl">
        <EventHistory reviews={reviews} hostId={event.host_id} />
      </div>
    </EventFrame>
  );
}
