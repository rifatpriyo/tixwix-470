import Link from "next/link";
import { LockOpen1Icon } from "@radix-ui/react-icons";
import { EventFrame } from "@/components/event-frame";
import { GuestManager } from "@/components/guest-manager";
import { Pages } from "@/components/pages";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { EventDetail } from "@/lib/events";
import type { GuestList } from "@/lib/guests";

/** The guest list of one event, for its host. */
export function GuestsView({
  event,
  list,
  page = 1,
  more = false,
  assistant,
}: {
  event: EventDetail;
  /** Null for a public event. */
  list: GuestList | null;
  page?: number;
  more?: boolean;
  assistant?: boolean;
}) {
  const path = `/host/events/${event.id}`;
  return (
    <EventFrame event={event} current="guests" assistant={assistant}>
      {list ? (
        <>
          <GuestManager event={event} list={list} />
          <Pages
            label="Guest pages"
            page={page}
            more={more}
            href={(to) => `${path}/guests?page=${to}`}
          />
        </>
      ) : (
        <EmptyState
          icon={<LockOpen1Icon />}
          title="This event is public"
          description="Everybody can find it and buy tickets. A private event has a guest list: choose “Private” under Details, before the first ticket is held."
        >
          <Link href={path} className={buttonVariants()}>
            Open details
          </Link>
        </EmptyState>
      )}
    </EventFrame>
  );
}
